# Implementation plan & progress

Production rollout of the Health-Tracker agent back-end: Cloud Run (free tier, `us-east4`), Secret Manager, Neon Postgres (AWS `us-east-1`).
Why: [decisions.md](decisions.md) · Details per file: [production-changes.md](production-changes.md) · Infra commands: [deploy.md](deploy.md)

**How to use:** work one part at a time, tick `[x]` when merged, and add a line to the [log](#progress-log).

Status: ⬜ not started · 🟨 in progress · ✅ done

---

## Phase 1: Code (must, before real users)

### Part 1.1: Config from env ✅

- [x] `src/agent.ts`: drop `./secrets.js`, `new Anthropic({ timeout: 60_000, maxRetries: 2 })`
- [x] `MODEL` from env, default `claude-sonnet-5` ([decisions.md §8](decisions.md#8-model-claude-sonnet-5-set-by-model))
- [x] Delete `src/secrets.ts`, `src/secrets.example.ts`
- [x] Add `.env.example`
- [x] Update `.gitignore` (`.env*`)

### Part 1.2: Build fix ⬜

- [ ] `tsconfig.build.json` (`include: ["src"]`), `"build": "tsc -p tsconfig.build.json"`
- [ ] `package.json`: `engines.node >= 22`
- [ ] `Dockerfile` + `.dockerignore` ([deploy.md §5](deploy.md#5-add-a-dockerfile-and-dockerignore))

### Part 1.3: Server wiring ⬜

- [ ] Shared `pg.Pool` from `DATABASE_URL`; `PostgresStore(pool, principal)` per request
- [ ] `GET /healthz` (200, no auth)
- [ ] Error mapping: 400 bad body, 404, 409 (`ConflictError` + `BusyError`), 429, 500
- [ ] Body size limit + runtime validation of request bodies
- [ ] `x-request-id` + one JSON log line per request (no message content)
- [ ] Graceful SIGTERM: stop accepting, `pool.end()`

### Part 1.4: Auth ⬜

- [ ] `src/auth.ts`: App Attest challenge/register, session token sign/verify (`SESSION_SECRET`), `principalOf()`
- [ ] Routes `/auth/challenge`, `/auth/register`, `/auth/refresh`
- [ ] `/chat/*` returns 401 without a valid token

### Part 1.5: Quota ⬜

- [ ] `src/quota.ts`: check before turn, add `message.usage` after
- [ ] Over limit returns 429

### Part 1.6: Retention ⬜

- [ ] Internal endpoint running the retention `DELETE`s (protected, for Cloud Scheduler)

### Part 1.7: Tests ⬜

- [ ] 401, 404 for another user's id, 400, 409 `BusyError`, 429, `/healthz`
- [ ] `npm run typecheck && npm test` green

---

## Phase 2: Infra ([deploy.md](deploy.md))

### Part 2.1: Database ⬜

- [ ] Neon project in AWS `us-east-1`, pooled connection string
- [ ] `psql "$DATABASE_URL" -f sql/schema.sql`

### Part 2.2: Local production run ⬜

- [ ] `npm ci && npm test && npm run build`
- [ ] `node dist/src/server.js` with real env vars
- [ ] `docker build .` succeeds

### Part 2.3: Google Cloud project ⬜

- [ ] Project set; APIs enabled (run, secretmanager, cloudbuild, artifactregistry)

### Part 2.4: Secrets ⬜

- [ ] New production API key in its own Console workspace
- [ ] `anthropic-api-key`, `database-url`, `session-secret` created
- [ ] Runtime service account has `secretAccessor` on all three

### Part 2.5: Deploy ⬜

- [ ] `gcloud run deploy health-agent …` ([deploy.md §8](deploy.md#8-deploy))

### Part 2.6: Smoke test ⬜

- [ ] `/healthz` returns 200
- [ ] `/chat/messages` without a token returns 401
- [ ] Logs clean
- [ ] One real message from a device

### Part 2.7: Money guards ⬜

- [ ] Claude Console monthly spend limit
- [ ] Google Cloud billing budget + email alert
- [ ] Cloud Scheduler calls the retention endpoint

### Part 2.8: Ship ⬜

- [ ] App release config → `run.app` URL
- [ ] TestFlight build

---

## Phase 3: After launch (should)

### Part 3.1: Cost ⬜

- [ ] `cache_control` on system + tools
- [ ] Transcript cap (new conversation or trim old turns)

### Part 3.2: Correctness ⬜

- [ ] Make late tool outcomes append-only, then evaluate `claude-sonnet-5-5`
- [ ] `src/tools.ts` schemas checked against the real iOS handlers; drop the "generated from" comment

### Part 3.3: CI ⬜

- [ ] typecheck + `npm test` on every push

### Part 3.4: Privacy ⬜

- [ ] "Delete my data" endpoint
- [ ] Anthropic zero-data-retention checked
- [ ] LGPD review (if users are in Brazil)

### Part 3.5: Cleanup 🟨

- [ ] Rewrite `README.md` (env vars, schema, deploy, link `docs/`)
- [x] Replace "course blueprint" / "lesson N" comments

---

## Progress log

| Date       | Part | Note                                                          |
| ---------- | ---- | ------------------------------------------------------------- |
| 2026-12-17 | n/a  | Plan and docs written                                         |
| 2026-12-17 | 3.5  | Removed blueprint/lesson comments                             |
| 2026-12-19 | 1.1  | Config from env, `secrets.ts` deleted; `.env.example` pending |
