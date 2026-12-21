# Production decisions

Status: accepted, 2026-12-17.

## Context

This repo started as the blueprint/reference implementation of the Health-Tracker agent back-end. It is now the real back-end for the iPhone app. Goal: run it in production at (near) zero fixed cost.

## Decisions

### 1. Compute: Google Cloud Run, free tier

- Container service, scale to zero: `--min-instances 0 --max-instances 3`.
- Region **`us-east4`** (close to the database, see 3).
- `--timeout 300`, equal to `LEASE_SECONDS` in `src/store-postgres.ts`, so a live request never loses its conversation lease.
- `--allow-unauthenticated` at the Cloud Run level. The app's own auth (decision 4) does the checking.
- **Trade-off:** cold starts after idle periods. Accepted for cost.

### 2. Secrets: Google Secret Manager, environment only

- Three secrets: `anthropic-api-key`, `database-url`, `session-secret`.
- Injected as env vars by Cloud Run (`--set-secrets`), **pinned to a version** (`:1`). Bump the version on rotation.
- `src/secrets.ts` / `src/secrets.example.ts` are **deleted**. The SDK reads `ANTHROPIC_API_KEY` from the environment.
- Local dev keeps `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` as env vars for a gateway.
- Production uses a **new API key in its own Claude Console workspace**, separate from dev.

### 3. Database: Neon serverless Postgres

- Neon project in **AWS `us-east-1`**. It's near Cloud Run `us-east4` (both in Northern Virginia), and that matters because every lease and save is a round trip.
- Use the **pooled** connection string.
- Schema: `sql/schema.sql` (`conversations`, `usage_daily`).
- Store: `PostgresStore` (lease + fencing token per conversation). `InMemoryStore` is for tests/dev only.
- **Trade-off:** Neon free tier suspends when idle, so the first query after idle is slower. Accepted.

### 4. Auth: app-issued session tokens + App Attest

- Endpoints `/auth/challenge`, `/auth/register` and `/auth/refresh` issue a session token signed with `SESSION_SECRET`.
- Every `/chat/*` request: `principal = await principalOf(req.headers.authorization)`, or **401**.
- The principal is the `owner` of every conversation. Another user's conversation id returns 404, not 403.
- App Attest needs real hardware: test on a device, not the simulator.

### 5. Limits and money guards

- Per-principal daily quota in `usage_daily`, checked before each turn. Over quota returns **429**.
- Claude Console: monthly spend limit on the production workspace.
- Google Cloud: billing budget with an email alert.

### 6. Data retention (transcripts are health data)

- Delete conversations not updated in 7 days. Delete `usage_daily` rows older than 35 days.
- Run it from **Cloud Scheduler calling an internal endpoint**. An hourly timer inside the server is the fallback, but it's not reliable with `min-instances 0`, because there is no instance running to fire it.
- Logs: one JSON line per request with `x-request-id`, status and latency. **No message content.**

### 7. HTTP status mapping

| Case                                   | Status |
| -------------------------------------- | ------ |
| OK / SSE stream                        | 200    |
| Bad JSON / invalid body                | 400    |
| Missing/invalid token                  | 401    |
| Conversation not found (or not yours)  | 404    |
| Tool results don't match / `BusyError` | 409    |
| Daily quota exceeded                   | 429    |
| Anything else                          | 500    |

### 8. Model: `claude-sonnet-5`, set by `MODEL`

- `MODEL` overrides the default in `src/agent.ts`.
- `claude-sonnet-5-5` costs the same, with cheaper cache reads, but it ties thinking blocks to an unchanged history. `handleToolResults` replaces an earlier "Cancelled" result when the real outcome arrives late, so the next call may return a 400.
- Before switching: make that path append-only or set `prefix_mismatch_behavior: "drop_block"`, then compare both models with the evals.
