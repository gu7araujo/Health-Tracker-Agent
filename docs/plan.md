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

Done when: `npm run typecheck` passes, `git ls-files 'src/secrets*'` prints nothing, and `.env.example` lists `ANTHROPIC_API_KEY`, `DATABASE_URL`, `SESSION_SECRET`, `PORT` and `MODEL`.

### Part 1.2: Build fix ⬜

- [ ] `tsconfig.build.json` (`include: ["src"]`), `"build": "tsc -p tsconfig.build.json"`
- [ ] `package.json`: `engines.node >= 22`
- [ ] `Dockerfile` + `.dockerignore` ([deploy.md §5](deploy.md#5-add-a-dockerfile-and-dockerignore))

Done when: after deleting `dist/`, `npm run build` exits 0 and writes `dist/src/server.js`, the path the Dockerfile runs; `package.json` has `engines.node` `>=22`; and `Dockerfile` and `.dockerignore` exist.

### Part 1.3: Server wiring ⬜

- [ ] Shared `pg.Pool` from `DATABASE_URL`; `PostgresStore(pool, principal)` per request
- [ ] `GET /healthz` (200, no auth)
- [ ] Error mapping: 400 bad body, 404, 409 (`ConflictError` + `BusyError`), 429, 500
- [ ] Body size limit + runtime validation of request bodies
- [ ] `x-request-id` + one JSON log line per request (no message content)
- [ ] Graceful SIGTERM: stop accepting, `pool.end()`

Done when: a conversation survives a server restart; `/healthz` returns 200 without a token; each error case in [decisions.md §7](decisions.md#7-http-status-mapping) returns its listed status; an oversized body is rejected; each response has `x-request-id` and logs one JSON line without message content; and SIGTERM closes the pool and ends the process.

### Part 1.4: Auth ⬜

- [ ] `src/auth.ts`: App Attest challenge/register, session token sign/verify (`SESSION_SECRET`), `principalOf()`
- [ ] Routes `/auth/challenge`, `/auth/register`, `/auth/refresh`
- [ ] `/chat/*` returns 401 without a valid token

Done when: `/auth/register` rejects an invalid attestation, `/chat/*` accepts tokens from `/auth/register` and `/auth/refresh`, and `/chat/*` returns 401 when the token is missing or invalid.

### Part 1.5: Quota ⬜

- [ ] `src/quota.ts`: check before turn, add `message.usage` after
- [ ] Over limit returns 429

Done when: a completed turn adds its `message.usage` to the principal's `usage_daily` row, and a principal over the limit gets 429 with no Anthropic API call.

### Part 1.6: Retention ⬜

- [ ] Internal endpoint running the retention `DELETE`s (protected, for Cloud Scheduler)

Done when: an authorized call deletes `conversations` rows not updated in 7 days and `usage_daily` rows older than 35 days, and keeps newer rows; an unauthorized call is rejected and deletes nothing.

### Part 1.7: Tests ⬜

- [ ] 401, 404 for another user's id, 400, 409 `BusyError`, 429, `/healthz`
- [ ] `npm run typecheck && npm test` green

Done when: `npm run typecheck && npm test` is green, and `npm test` runs a test for each case listed above.

---

## Phase 2: Infra ([deploy.md](deploy.md))

### Part 2.1: Database ⬜

- [ ] Neon project in AWS `us-east-1`, pooled connection string
- [ ] `psql "$DATABASE_URL" -f sql/schema.sql`

Done when: `psql "$DATABASE_URL" -c '\dt'` lists `conversations` and `usage_daily`, and the host in `DATABASE_URL` is Neon's pooled (`-pooler`) host in `us-east-1`.

### Part 2.2: Local production run ⬜

- [ ] `npm ci && npm test && npm run build`
- [ ] `node dist/src/server.js` with real env vars
- [ ] `docker build .` succeeds

Done when: `npm ci && npm test && npm run build` and `docker build .` exit 0, and `curl -i localhost:8787/healthz` returns 200 from `node dist/src/server.js`.

### Part 2.3: Google Cloud project ⬜

- [ ] Project set; APIs enabled (run, secretmanager, cloudbuild, artifactregistry)

Done when: `gcloud services list --enabled` on the production project lists the `run`, `secretmanager`, `cloudbuild` and `artifactregistry` APIs.

### Part 2.4: Secrets ⬜

- [ ] New production API key in its own Console workspace
- [ ] `anthropic-api-key`, `database-url`, `session-secret` created
- [ ] Runtime service account has `secretAccessor` on all three

Done when: `gcloud secrets list` shows all three secrets, `gcloud secrets get-iam-policy` shows `secretAccessor` for the runtime service account on each, and the Claude Console shows the key in its own production workspace.

### Part 2.5: Deploy ⬜

- [ ] `gcloud run deploy health-agent …` ([deploy.md §8](deploy.md#8-deploy))

Done when: `gcloud run services describe health-agent --region us-east4` shows a ready revision, a `run.app` URL and the settings from [deploy.md §8](deploy.md#8-deploy).

### Part 2.6: Smoke test ⬜

- [ ] `/healthz` returns 200
- [ ] `/chat/messages` without a token returns 401
- [ ] Logs clean
- [ ] One real message from a device

Done when: against the `run.app` URL, the two `curl` calls in [deploy.md §9](deploy.md#9-smoke-test) return 200 and 401, a message from a real device gets a reply, and the service logs show no errors and no message content.

### Part 2.7: Money guards ⬜

- [ ] Claude Console monthly spend limit
- [ ] Google Cloud billing budget + email alert
- [ ] Cloud Scheduler calls the retention endpoint

Done when: the Claude Console shows the monthly spend limit, Google Cloud Billing shows the budget with its email alert, and a Cloud Scheduler run of the retention job succeeds.

### Part 2.8: Ship ⬜

- [ ] App release config → `run.app` URL
- [ ] TestFlight build

Done when: the TestFlight build, installed on a device, sends a chat message to the `run.app` URL and gets a reply.

---

## Phase 3: After launch (should)

### Part 3.1: Cost ⬜

- [ ] `cache_control` on system + tools
- [ ] Transcript cap (new conversation or trim old turns)

Done when: the second of two back-to-back API calls reports `cache_read_input_tokens` above 0, and a test shows that a transcript over the cap is trimmed or replaced by a new conversation.

### Part 3.2: Correctness ⬜

- [ ] Make late tool outcomes append-only, then evaluate `claude-sonnet-5-5`
- [ ] `src/tools.ts` schemas checked against the real iOS handlers; drop the "generated from" comment

Done when: a test shows that a late tool outcome leaves earlier messages unchanged, `npx tsx test/verify-conversation.ts` passes, [decisions.md §8](decisions.md#8-model-claude-sonnet-5-set-by-model) records the `claude-sonnet-5-5` eval result, every schema in `src/tools.ts` matches its iOS handler, and `grep "generated from" src/tools.ts` finds nothing.

### Part 3.3: CI ⬜

- [ ] typecheck + `npm test` on every push

Done when: a push triggers a GitHub Actions run that passes `npm run typecheck` and `npm test`.

### Part 3.4: Privacy ⬜

- [ ] "Delete my data" endpoint
- [ ] Anthropic zero-data-retention checked
- [ ] LGPD review (if users are in Brazil)

Done when: after a call to the "delete my data" endpoint, the database holds no rows for that user and still holds other users' rows; and [decisions.md](decisions.md) records the zero-data-retention answer and the LGPD outcome (or that no users are in Brazil).

### Part 3.5: Cleanup 🟨

- [ ] Rewrite `README.md` (env vars, schema, deploy, link `docs/`)
- [x] Replace "course blueprint" / "lesson N" comments

Done when: `README.md` covers the env vars, schema setup and deploy and links `docs/`, and `grep -rniE "blueprint|lesson [0-9]" README.md src sql test tools evals --exclude-dir=results` finds nothing.

---

## Progress log

| Date       | Part | Note                                                                         |
| ---------- | ---- | ---------------------------------------------------------------------------- |
| 2026-12-17 | n/a  | Plan and docs written                                                        |
| 2026-12-17 | 3.5  | Removed blueprint/lesson comments                                            |
| 2026-12-17 | n/a  | ESLint, Prettier and the Husky pre-commit hook added                         |
| 2026-12-19 | 1.1  | Config from env, `secrets.ts` deleted; `.env.example` pending                |
| 2026-12-19 | n/a  | Five conversation-loop bugs fixed; exhaustive checker added                  |
| 2026-12-19 | n/a  | Cloud setup script and pstack model config added (#2)                        |
| 2026-12-21 | 1.1  | Part merged, including `.env.example`                                        |
| 2026-12-21 | n/a  | Evals check the judge model before spending                                  |
| 2026-12-21 | n/a  | Cloud setup installs dependencies; Claude Code denied access to `.env` files |
| 2026-12-21 | n/a  | Pre-push hook and Claude Code turn-end checks added                          |
| 2026-12-21 | 3.3  | CI runs typecheck, lint, format check and tests (#4)                         |
| 2026-12-21 | n/a  | Claude blocked from changing the `main` ruleset; PR flow documented (#5)     |
| 2026-12-21 | n/a  | Privacy reviewer and `/pre-merge` skill added (#6)                           |
| 2026-12-22 | n/a  | Prompt-audit fixes (#7)                                                      |
| 2026-12-24 | 3.3  | CI also runs the conversation-loop checker, `npm run verify` (#11)           |
