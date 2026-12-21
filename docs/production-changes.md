# Production changes, file by file

The agent loop (`src/agent.ts`), contract, tools and `PostgresStore` stay. What changes is the wiring around them. See [decisions.md](decisions.md) for the why and [deploy.md](deploy.md) for the infra steps.

## Must (before real users)

### `src/agent.ts`

- Drop the `./secrets.js` import. Client: `new Anthropic({ timeout: 60_000, maxRetries: 2 })`. The SDK reads `ANTHROPIC_API_KEY`, or `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN`, from the env.
  - Check: 60 s × 3 attempts = 180 s, which fits Cloud Run's 300 s. Non-streaming calls with thinking at `effort: "medium"` can come close to 60 s. Watch for timeouts in the logs.
- `MODEL` from env, default `claude-sonnet-5`. Why not `claude-sonnet-5-5` yet: [decisions.md §8](decisions.md#8-model-claude-sonnet-5-set-by-model).
- Confirm the `server-side-fallback-2026-07-01` beta and `fallbacks: "default"` work on the production workspace.
- After each API call, add `message.usage` to `usage_daily` (quota).

### `src/secrets.ts`, `src/secrets.example.ts`

- Delete both. Replace with a `.env.example` listing `ANTHROPIC_API_KEY`, `DATABASE_URL`, `SESSION_SECRET`, `PORT`, `MODEL`.

### `src/server.ts`

- One shared `pg.Pool` from `DATABASE_URL`. Per request: `principalOf(authorization)` → `new PostgresStore(pool, principal)` → handlers.
- New routes: `GET /healthz` (200, no auth), `/auth/challenge`, `/auth/register`, `/auth/refresh`, and an internal retention endpoint for Cloud Scheduler.
- Error mapping as in [decisions.md §7](decisions.md#7-http-status-mapping). Today `BusyError` falls through to 500 and bad JSON to 500.
- Body size limit; runtime validation of request bodies, which today are cast with `as T` and trusted.
- `x-request-id` header plus one JSON log line per request, with no message content.
- On SIGTERM (Cloud Run scale-down): stop accepting requests, `pool.end()`.

### New files

- `src/auth.ts`: App Attest challenge/register, session token sign/verify with `SESSION_SECRET`, `principalOf()`.
- `src/quota.ts`: check before a turn, increment after; over the limit, throw so the server answers 429.
- `src/config.ts` (optional): read and validate env once and fail fast at startup.

### Build: `tsconfig.json`, `package.json`, Docker

- **Blocker:** `tsconfig.json` includes `evals/`, but the Dockerfile copies only `src` + `tools`, so `tsc` fails in the image. Fix: add `tsconfig.build.json` with `include: ["src"]` and `"build": "tsc -p tsconfig.build.json"`. The Dockerfile then doesn't need `COPY tools`.
- Add `"engines": { "node": ">=22" }`.
- Add `Dockerfile` + `.dockerignore` (see [deploy.md step 5](deploy.md#5-add-a-dockerfile-and-dockerignore)).

### `sql/schema.sql`

- Apply once with `psql "$DATABASE_URL" -f sql/schema.sql` (idempotent: `IF NOT EXISTS`).
- The retention `DELETE`s move into the internal retention endpoint.

## Should

- **`src/agent.ts`, prompt caching:** `SYSTEM` and `TOOLS` are byte-identical on every call. Add a `cache_control` breakpoint to cut input cost.
- **`src/agent.ts`, transcript cap:** transcripts grow without limit. Cap them (start a new conversation or trim old turns) before they hit the context window and cost too much.
- **`src/tools.ts`:**
  - It is now the source of truth (`assets/health-tracker-tools.js` is not in this repo), so drop the "generated from" comment.
  - Check every schema against the real iOS handlers: field names, enums, 0–5 L water, `get_days` shape.
- **`src/store.ts`:** keep the interface, and mark `InMemoryStore` as tests/dev only.
- **`test/`:** add tests for:
  - auth (401; another user's id → 404)
  - quota (429)
  - body validation (400)
  - `BusyError` (409)
  - `/healthz`
- **CI:** typecheck + `npm test` on every push.
- **Privacy:** a "delete my data" endpoint. Check Anthropic zero-data-retention, and LGPD if the users are in Brazil.

## Keep as dev tooling (not in the image)

- `tools/phone.ts`, `tools/fake-phone.ts`: point them at the deployed URL with a token.
- `evals/`: regression checks for prompt/model changes. Grow `cases.ts`/`gold.ts` from real usage.

## Clean up

- `README.md`: rewrite. Remove the "course blueprint" and "lesson N" references. Document env vars, schema setup, deploy, and link `docs/`.
- Code comments: replace "lesson N" references with plain explanations.
