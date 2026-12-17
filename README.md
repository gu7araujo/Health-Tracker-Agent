# Health-Tracker Agent: back-end

Chat back-end for the Health-Tracker iPhone app. The user chats with Claude (Anthropic API) to log meals, water, workouts and mood, and to get insights from their past days. The user's health log lives **only on the phone**: the back-end relays tool calls to the app, the app runs them (asking the user to confirm every write) and sends results back.

**iPhone app (front-end):** [gu7araujo/Health-Tracker-App](https://github.com/gu7araujo/Health-Tracker-App). It runs the tools on-device and holds the data models (days, meals, workouts, mood) that `src/tools.ts` must match.

> **Status:** moving from reference implementation to production. Track progress in [docs/plan.md](docs/plan.md).

## Architecture

```
iPhone app ──HTTPS──▶ back-end (Cloud Run) ──▶ Anthropic Messages API
     ▲                     │
     └── tool calls ◀──────┘──▶ Postgres (Neon): conversation transcripts, quota
```

- **Endpoints:** `POST /chat/messages`, `POST /chat/tool-results`, `GET /chat/state` (JSON, or SSE with `Accept: text/event-stream`).
- **Tools:** `get_days` (read) and `log_water`, `manage_meal`, `manage_workout`, `set_mood` (writes, need user confirmation).
- **State:** the transcript is the state. The next step is read off its last message.

## Layout

| Path                    | What                                                                        |
| ----------------------- | --------------------------------------------------------------------------- |
| `src/agent.ts`          | The agent loop: the single API call, message / tool-result / state handlers |
| `src/tools.ts`          | System prompt + the five tool definitions                                   |
| `src/contract.ts`       | Back-end ↔ app types                                                        |
| `src/server.ts`         | `node:http` server                                                          |
| `src/store.ts`          | Conversation store interface + in-memory store (dev/tests)                  |
| `src/store-postgres.ts` | Postgres store with per-conversation lease (production)                     |
| `sql/schema.sql`        | Database schema                                                             |
| `tools/`                | `fake-phone.ts`: terminal stand-in for the iPhone app                       |
| `evals/`                | Evals against the real model (billed)                                       |
| `test/`                 | Mocked tests (no network, free)                                             |
| `docs/`                 | Plan, decisions, production changes, deploy checklist                       |

## Development

Requires Node 22+.

```bash
npm install
npm run typecheck
npm test                 # mocked, free
```

Run locally with real API calls (billed). Set `ANTHROPIC_API_KEY` in your environment, or copy `src/secrets.example.ts` to `src/secrets.ts` (gitignored; being removed, see [plan Part 1.1](docs/plan.md)):

```bash
npm run dev              # http://localhost:8787 (PORT to change)
npm run phone            # second terminal: chat as the app, confirm writes
```

### Evals

```bash
npm run eval                                   # free: lists cases, estimates cost
npm run eval -- --go                           # billed: every case × 3, baseline
npm run eval -- --go --variant scope-line      # billed: compare a prompt variant
npm run eval:compare -- evals/results/A.json evals/results/B.json
npm run eval:judge -- --go                     # billed: check the LLM judge on known answers
```

## Production

Google Cloud Run (`us-east4`) + Secret Manager + Neon Postgres (AWS `us-east-1`).

- [docs/plan.md](docs/plan.md): implementation plan and progress
- [docs/decisions.md](docs/decisions.md): why this stack
- [docs/production-changes.md](docs/production-changes.md): changes per file
- [docs/deploy.md](docs/deploy.md): deploy checklist

Never commit secrets: production keys live in Google Secret Manager only.
