# Deploy checklist

Cloud Run in `us-east4`, Neon Postgres in AWS `us-east-1`, secrets in Google Secret Manager. Why: [decisions.md](decisions.md). Code changes needed first: [production-changes.md](production-changes.md).

## 1. Config from the environment only

In `src/agent.ts`, drop the `./secrets.js` import and let the SDK read the environment (`ANTHROPIC_API_KEY`; locally you can keep `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` as env vars for your gateway):

```ts
const client = new Anthropic({ timeout: 60_000, maxRetries: 2 });
```

`src/secrets.ts` is then no longer part of the build.

## 2. Wire auth, store and limits in `server.ts`

Per request: `principal = await principalOf(req.headers.authorization)` (401 on failure) → `new PostgresStore(pool, principal)` → handlers.

- Map `BusyError` → 409 and quota → 429.
- Add `GET /healthz` (200, no auth) and a body-size limit.
- Add the `x-request-id` header and one JSON log line per request.
- Add `/auth/challenge`, `/auth/register`, `/auth/refresh`.

## 3. Create the database

Neon → new project in AWS `us-east-1` → copy the **pooled** connection string, then:

```bash
psql "$DATABASE_URL" -f sql/schema.sql
```

## 4. Build and test locally, the production way

```bash
npm ci && npm test && npm run build
DATABASE_URL=… SESSION_SECRET=… ANTHROPIC_API_KEY=… node dist/src/server.js
```

`build` = `tsc`, `start` = `node dist/src/server.js`.

> **Note:** `tsconfig.json` includes `evals/`. Switch `build` to a `tsconfig.build.json` that includes `src` only, or the Docker build in step 5 fails.

## 5. Add a Dockerfile and .dockerignore

```dockerfile
# Dockerfile
FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
USER node
CMD ["node", "dist/src/server.js"]
```

```
# .dockerignore
node_modules
dist
src/secrets.ts
.env*
evals/results
```

The server already listens on `process.env.PORT`, which Cloud Run sets.

## 6. Set up the Google Cloud project

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable run.googleapis.com secretmanager.googleapis.com \
  cloudbuild.googleapis.com artifactregistry.googleapis.com
```

## 7. Store the three secrets

Use a **new** production API key from its own Console workspace.

```bash
printf %s "sk-ant-…"        | gcloud secrets create anthropic-api-key --data-file=-
printf %s "postgresql://…"  | gcloud secrets create database-url      --data-file=-
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create session-secret --data-file=-

# let Cloud Run's runtime service account read them (repeat for each secret)
gcloud secrets add-iam-policy-binding anthropic-api-key \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

## 8. Deploy

```bash
gcloud run deploy health-agent --source . --region us-east4 \
  --allow-unauthenticated \
  --timeout 300 --max-instances 3 --min-instances 0 \
  --set-secrets ANTHROPIC_API_KEY=anthropic-api-key:1,DATABASE_URL=database-url:1,SESSION_SECRET=session-secret:1
```

`--allow-unauthenticated` lets the app reach the service; the app's own auth does the checking. Secrets are pinned to version `1`: bump the number when you rotate.

## 9. Smoke test

```bash
curl -i https://health-agent-….run.app/healthz            # 200
curl -i -X POST https://health-agent-….run.app/chat/messages   # 401: auth is on
gcloud run services logs read health-agent --region us-east4 --limit 20
```

Then send one real message from the app on a device (App Attest needs real hardware).

## 10. Set the money guards

- Claude Console: a monthly spend limit on the production workspace.
- Google Cloud: a billing budget with an email alert.
- Schedule the retention `DELETE`: Cloud Scheduler calling an internal endpoint (preferred with `min-instances 0`), or once an hour inside the server.

## 11. Point the app at the URL and ship to TestFlight

Release configuration → the `run.app` URL. In the app, also ship: the consent screen, the auth token ([decisions.md §4](decisions.md#4-auth-app-issued-session-tokens--app-attest)), error handling ([decisions.md §7](decisions.md#7-http-status-mapping)) and request timeouts.
