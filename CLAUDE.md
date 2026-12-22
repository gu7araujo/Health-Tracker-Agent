# CLAUDE.md

Back-end (TypeScript, Node 22, ESM) for the Health-Tracker iPhone app's Claude chat agent. Overview: [README.md](README.md).

## Related repo: the iPhone app

The front-end lives in https://github.com/gu7araujo/Health-Tracker-App (public). Check it when you need the real implementation:

- data models (day, meal, workout, mood, day status)
- the tool handlers that run `get_days`, `log_water`, `manage_meal`, `manage_workout`, `set_mood`
- the client side of the contract in `src/contract.ts`

Tool schemas in `src/tools.ts` must match the app. A local checkout may be listed in `CLAUDE.local.md`.

## Commands

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint, type-aware
npm run format      # Prettier --write (format:check to verify)
npm test            # mocked tests, no network, free: pre-push and CI run it
npm run test:fast   # same minus the slow PGlite test (~1.5 s); the Stop hook runs it with typecheck
npx tsx test/<file>.test.ts   # one test file, e.g. test/loop.test.ts: use while iterating
npm run dev         # local server, REAL billed API calls
npm run eval        # free listing; adding --go makes billed calls
```

A pre-commit hook (Husky + lint-staged) runs `eslint --fix` and `prettier --write` on staged files, and a pre-push hook runs `npm run typecheck` and `npm test`; don't bypass either with `--no-verify`.

`main` is protected by a GitHub ruleset: no direct pushes. Work on a branch and open a PR; CI (`.github/workflows/ci.yml`: typecheck, lint, format check, tests) must pass before merge. Never edit or delete the ruleset.

Never run billed commands (`dev` against the real API, `eval -- --go`, `eval:judge -- --go`) unless asked.

## Working on the plan

- The production rollout is tracked in [docs/plan.md](docs/plan.md). Work one part at a time.
- When a part is done: tick its checkboxes, set its status (⬜ → 🟨 → ✅), and add a dated row to the progress log.
- The progress log records merged work, not only finished parts: one row per topic, with Part `n/a` for work outside the plan.
- If a decision changes, update [docs/decisions.md](docs/decisions.md) in the same change.
- Production stack: Cloud Run `us-east4`, Secret Manager, Neon Postgres AWS `us-east-1`.

## Code rules

- `src/agent.ts` is the only place that calls the Anthropic API. Keep `SYSTEM` and `TOOLS` byte-identical across calls (prompt caching).
- Conversation state is the transcript itself. Append assistant content verbatim; don't add a separate state field.
- Every `tool_use` needs a matching `tool_result`, results first in the user turn.
- Write tools must stay in `WRITE_TOOLS` (`src/tools.ts`), so the app asks the user to confirm.
- Storage goes through the `ConversationStore` interface. `InMemoryStore` is for tests/dev only; production uses `PostgresStore`.
- Imports use the `.js` extension (NodeNext).
- Inferred types over annotations. `any` is the enemy: use `unknown` and narrow it.
- Keep it simple: `node:http`, no framework, minimal dependencies.

## Security & privacy (public repo)

- Transcripts are **health data**: never log message content; keep retention short.
- No secrets in code or commits. Config comes from env vars, and in production from Google Secret Manager.
- `src/secrets.ts` and `.env*` are gitignored and must stay that way.
- Every conversation query is scoped to its `owner` (the authenticated principal).
