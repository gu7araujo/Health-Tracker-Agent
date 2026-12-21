# Repo workflow & verification scaffolding vs. Claude Code best practices

Scope: how /home/user/Health-Tracker-Agent supports the workflow the article recommends (verification, plan/spec, git hygiene, CI, docs, cost safety, headless/parallel use). CLAUDE.md/.claude contents are only mentioned where they touch the workflow.

Source key:
- Article = [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) (fetched 2026-12-21).
- Repo files are cited as `path:line` (local repo, HEAD `db8b2e7`, branch `main` + `claude/blissful-hawking-fevxys`). Commands below were run by me in this session; "observed" = my own run output.

**Important note on the article version:** the live article (fetched 2026-12-21) is organised as "Tell Claude what it can't see / Give Claude a check to run / Enforce the rules that can't have exceptions / Change a default / Steer the session / Let Claude run without you / What you can stop doing". It no longer has a section titled "explore → plan → implement → commit" and does not mention plan mode; the closest equivalents now are "Brainstorm with Claude first" (interview → SPEC.md → fresh session) and "Review against your spec" — [Article](https://code.claude.com/docs/en/best-practices). The report writer should not attribute the explore/plan/implement/commit wording to the current page.

## Can Claude verify changes quickly and cheaply?

### Takeaway
The repo has unusually strong, free verification: mocked loop tests, a PGlite Postgres test, tests that test the eval graders, and an exhaustive model-checker for the conversation loop — all ~25 s total and network-free. But on a **fresh checkout `npm test`, `npm run typecheck`, `npm run lint` and `npm run eval` all fail** because `src/agent.ts` imports the gitignored `src/secrets.ts`; and nothing enforces running the checks (no Stop hook, no CI).

### Cited Findings
- Article: "Give Claude something it can run that comes back pass or fail"; "If your repo already has one of these, the single most useful line in your `CLAUDE.md` is the command that runs it"; ask Claude for *evidence* (command + output) — [Article](https://code.claude.com/docs/en/best-practices)
- Article lists escalating strictness: in the prompt → `/goal` → a `Stop` hook (exit 2 sends Claude back; example `tsc --noEmit 1>&2 || exit 2`) → `/code-review` in a fresh subagent; the deterministic column for "When it's done" is "Tests, typecheck, a `Stop` hook, CI" — [Article](https://code.claude.com/docs/en/best-practices)
- Repo: CLAUDE.md "Commands" lists `typecheck`, `lint`, `format`, `npm test  # mocked tests, no network, free: run after every change` (CLAUDE.md lines ~18-27). This matches the article's "most useful line" advice. — repo `CLAUDE.md`
- Repo: `package.json` `"test": "tsx test/loop.test.ts && tsx test/edges.test.ts && tsx test/store-postgres.test.ts && tsx test/evals.test.ts"`. Mock helper `test/mock.ts:1` "Replaces the SDK's beta messages.create with a fake: no network, no API key, no cost." — repo `package.json`, `test/mock.ts`
- Coverage by file: `test/loop.test.ts` (72 lines, happy path), `test/edges.test.ts` (48 lines: cancelled card, 529 overload then retry), `test/store-postgres.test.ts` (59 lines, uses `@electric-sql/pglite` in-process, lease/fencing), `test/evals.test.ts` (147 lines: "Tests the evals themselves, with a scripted model... Known-good... must pass; known-bad runs must fail, for the right reason"). No test touches `src/server.ts` (HTTP layer) — plan Part 1.7 (`docs/plan.md:51-54`) lists those tests as not done. — repo `test/*`
- `test/verify-conversation.ts` (355 lines) is NOT in `npm test`; it is documented by the `verify-conversation-loop` skill ("runs the REAL handlers... through every order of requests × API outcomes"; skill says "~5 s"). — repo `test/verify-conversation.ts:1-3`, `.claude/skills/verify-conversation-loop/SKILL.md`
- **Observed (fresh checkout, after `npm ci --ignore-scripts`):** `npm test` → `ERR_MODULE_NOT_FOUND ... src/secrets.js imported from src/agent.ts`; `npm run typecheck` → `src/agent.ts(4,77): error TS2307: Cannot find module './secrets.js'`; `npm run lint` → 3 errors `no-unsafe-assignment` at `src/agent.ts:12-13` (cascading from the missing module); `npm run eval` → same ERR_MODULE_NOT_FOUND. Cause: `src/agent.ts:4` `import ... from "./secrets.js"`, and `.gitignore` lists `src/secrets.ts`. README says to copy `src/secrets.example.ts` only for *billed* local runs (`README.md:47`), and CLAUDE.md does not mention the stub at all. The verifier works around it itself (`test/verify-conversation.ts:95-106` copies `src/` to a scratch dir and writes a stub `secrets.ts`), so the verifier passes on a fresh checkout while `npm test` doesn't.
- **Observed (scratch copy with `secrets.example.ts` copied to `secrets.ts`, `ANTHROPIC_BASE_URL` pointed at a dead port to guarantee no network):** all green. `npm test` 13.1 s wall ("ok: 2 API calls...", "ok: cancelled result first...", "pg store OK", "ok: 33 gold runs pass, a do-nothing agent and 10 planted mistakes are caught"). Per file: loop 0.48 s, edges 0.49 s, store-postgres **11.9 s** (PGlite WASM startup dominates; test has only one 300 ms sleep, `test/store-postgres.test.ts:31`), evals 0.53 s. `typecheck` 1.3 s clean; `lint` 3.8 s clean; `test/verify-conversation.ts` 9.2 s, 4 properties PASS, "127321 requests checked from 4351 states, up to 6 requests deep".
- `npm run format:check` (project Prettier 3.10.3) flags `.claude/rules/pstack-models.md` as unformatted (added in commit `0c9e263` by a Claude cloud session).
- `npm run eval` (no `--go`) prints the case list and cost estimate and "Nothing was sent. Add --go to make real, billed calls." (`evals/run.ts:68-70`); `eval:judge` without `--go` prints "12 criteria × 2 replies = 24 judge calls. Nothing was sent." (`evals/check-judge.ts:23-25`).

### Inferences
- Speed is good for an inner loop except the PGlite test (~12 of 13 s); a `test:fast` script (loop+edges+evals, ~1.5 s) and keeping store-postgres in the full suite would help Claude iterate.
- The fresh-checkout failure is the single biggest practical gap: every cloud session, worktree (`claude -w`) or CI job starts without `src/secrets.ts`, so Claude's first "run the tests" fails and it must rediscover the fix. Plan Part 1.1 (`docs/plan.md:14-19`, drop `./secrets.js`, read env) fixes this permanently; until then either add `src/secrets.ts` to a `.worktreeinclude` (article recommends this for gitignored files) or make tests stub it like the verifier does, or add one line to CLAUDE.md ("`cp src/secrets.example.ts src/secrets.ts` before running tests").
- Suggested: a `Stop` hook running `npm run typecheck 1>&2 && npm test 1>&2 || exit 2` (or a cheaper subset), matching the article's example; or at least add `npm run lint` + `format:check` to "after every change".
- Suggested: add `verify-conversation` to `package.json` (e.g. `npm run verify`) so it is discoverable by command and runnable in CI; keep the skill as the explanation.
- Worth keeping: mocked SDK, PGlite in-process Postgres, eval-grader self-tests with planted mistakes, and the exhaustive checker — these are exactly the "pass/fail check" the article wants, and better than most repos.

### Gaps
- No screenshot/UI verification is applicable here (back-end only); the article's `/verify`/browser-screenshot advice maps instead to `npm run phone` (`tools/fake-phone.ts`), which needs a running billed `dev` server — not exercised.
- Did not measure `--variants` mode of the verifier.

## Does docs/plan.md work as the article's "spec / plan first" artifact?

### Takeaway
Yes, largely: `docs/plan.md` is a compact (138 lines) phased checklist with status emojis and a progress log, backed by `decisions.md` (64 lines), `production-changes.md` (70) and `deploy.md` (129) — about 400 lines total, small enough for context. But it is a rollout tracker rather than a per-task spec with acceptance criteria, it is mostly unstarted, and the progress log has not been kept up with recent work.

### Cited Findings
- Article: "Interview me until you could write the spec, then write it to SPEC.md", then "start a fresh session to build from it, so the build begins with a clean context and a written definition of done"; later "use a subagent to review the ... diff against SPEC.md, check every requirement is implemented and the listed edge cases have tests, report gaps that affect correctness and skip style" — [Article](https://code.claude.com/docs/en/best-practices)
- Article's unattended-run checklist Q1: "Does it know what done looks like? A goal condition, a spec file, or a failing test it has to turn green." — [Article](https://code.claude.com/docs/en/best-practices)
- Repo: `docs/plan.md:6` "work one part at a time, tick `[x]` when merged, and add a line to the log"; status legend `:8`; Phases 1-3 with 19 parts (`:12-127`); progress log has only 2 rows, both 2026-12-17 (`:133-138`). All parts ⬜ except 3.5 🟨. CLAUDE.md "Working on the plan" repeats this and adds "If a decision changes, update docs/decisions.md in the same change".
- Repo: `docs/production-changes.md` gives per-file changes (e.g. `:9` "Drop the `./secrets.js` import. Client: `new Anthropic({ timeout: 60_000, maxRetries: 2 })`") — effectively the spec detail for Phase 1. `docs/README.md:10` "Order of work: production-changes.md (code) → deploy.md (infra)."
- Some parts already state a definition of done, e.g. Part 1.7 "`npm run typecheck && npm test` green" (`docs/plan.md:54`), Part 2.6 smoke tests (`:85-90`).
- Git history: commit `727f654` ticked plan 3.5 and added a log row; commits `832fd62` (Husky), `140c5f8` (five loop bug fixes + checker), `012f2b5`, `0c9e263` made no plan/log update (they were outside any plan part). Plan Part 3.3 "CI" exists but is unticked (`docs/plan.md:116-118`).

### Inferences
- The plan + production-changes pair is a good spec substitute for Phase 1 code parts; it aligns with the article's "write a definition of done, build in a fresh session" pattern. Suggest each part get an explicit "Done when:" line (tests to add/turn green), so a session or a `/goal` can check it, and a review prompt "review the diff against docs/plan.md Part X and production-changes.md, skip style".
- Size is fine (~400 lines across 4 docs), so no context concern; keep it out of CLAUDE.md and linked, as now.
- Work outside the plan (bug fixes, tooling) isn't logged; either widen the log rule ("any notable change") or accept that the plan only tracks the rollout. The progress log at 2 rows means it currently tells Claude little about what has happened since 12-17 (e.g. the loop bug fixes).
- The plan's checkbox convention "tick when merged" vs. CLAUDE.md "When a part is done: tick" is slightly inconsistent (merge vs. done) — minor.

### Gaps
- No evidence on whether the user uses plan mode or interview-style spec writing in sessions (transcripts not available).

## Git hygiene: pre-commit hooks, commit style, branches

### Takeaway
Husky + lint-staged is set up correctly for humans, and commit messages are excellent (descriptive bodies, bullet lists, Co-Authored-By/Claude-Session trailers). But the pre-commit hook is not active in Claude cloud sessions (no `core.hooksPath` in this clone), shown by a Claude commit that left an unformatted file; and `main` has no branch protection.

### Cited Findings
- Repo: `.husky/pre-commit` = `npx lint-staged`; `package.json` lint-staged runs `eslint --fix` + `prettier --write` on `*.ts`, `prettier --write` on `*.{mjs,json,md}`; `prepare: node .husky/install.mjs`, which skips install when `NODE_ENV=production` or `CI=true` (`.husky/install.mjs:1-4`). CLAUDE.md: "don't bypass it with `--no-verify`."
- **Observed:** in this cloud checkout `git config --get core.hooksPath` is empty and there was no `node_modules` before I ran `npm ci --ignore-scripts`, so the hook would not run on a commit here. `prettier --check` fails on `.claude/rules/pstack-models.md`, committed in `0c9e263` by "Claude" from a cloud session.
- Git log (all 8 commits, 2026-12-17 → 12-19): 6 authored by the user and 2 by "Claude", **7 of 8 carry `Co-Authored-By: Claude Opus 5.5`** (only `808bc3d` "Add settings file..." doesn't); the two cloud-session commits also carry `Claude-Session:` URLs. Sizes: initial commit large; `727f654` 36 files +2931/−645 (lint/format/no-`any` sweep); `140c5f8` 7 files +476/−22 (bug fixes + checker); others 1-5 files. Branches: `claude/dreamy-ritchie-8bbr8m` merged via PR #2 (`db8b2e7`); current branch `claude/blissful-hawking-fevxys`.
- **Observed:** `gh api repos/gu7araujo/Health-Tracker-Agent/branches/main/protection` → "Branch not protected (HTTP 404)".
- Article: lint-staged-style rules vs hooks — the article recommends a `PostToolUse` hook running Prettier after every `Edit|Write` "whether Claude remembers the rule no longer matters, because Claude isn't the one running it", and for unattended/cloud runs "protect `main` with a GitHub branch rule the task can't bypass"; "Who has the last word: Branch protection, a person who approves the merge" — [Article](https://code.claude.com/docs/en/best-practices)
- Article: "A worktree is a fresh checkout, which means gitignored files like `.env` aren't there and dependencies aren't installed... For dependencies, keep the install command in `CLAUDE.md`" — [Article](https://code.claude.com/docs/en/best-practices)

### Inferences
- Git hooks live outside Claude Code's harness and depend on `npm install` having run `prepare`; cloud sessions and fresh worktrees skip that. A Claude Code `PostToolUse` Prettier/ESLint hook in `.claude/settings.json` (article's example) would format regardless; or add `npm ci` to the cloud environment setup script (`scripts/cloud-setup` currently only installs the pstack plugin) so Husky gets installed.
- Commit-message style and the small, focused later commits are worth keeping; the `727f654` sweep mixed several concerns (lint config, `any` removal, doc cleanup) — acceptable for tooling, but per-concern commits are easier to review.
- Enable branch protection on `main` (require PR + status checks once CI exists) — especially since Claude cloud sessions push `claude/*` branches.

### Gaps
- Only 8 commits exist, so "last ~50 commits" analysis is limited to these 8; usage patterns are inferred from a small sample.

## CI and code review automation

### Takeaway
There is no CI at all: no `.github/` directory, no workflows, no Claude GitHub Action or automated review. CI is a planned but unstarted item (plan Part 3.3).

### Cited Findings
- Repo: no `.github/` directory at repo root (observed `ls -la`). `docs/plan.md:116-118` "Part 3.3: CI ⬜ — typecheck + `npm test` on every push".
- `.husky/install.mjs` already anticipates CI (`CI=true` skip), so a workflow would not break on `prepare`.
- Article: CI is in the deterministic "When it's done" column; `claude -p` "is how Claude Code ends up in CI jobs, git hooks, and shell loops"; `/loop 15m check CI on this branch, and if it's red pull the failing job's log, fix it and push`; `/code-review` "reviews the diff in a fresh subagent that hasn't seen your conversation" — [Article](https://code.claude.com/docs/en/best-practices)

### Inferences
- Suggested minimal workflow: Node 22, `npm ci`, stub secrets (`cp src/secrets.example.ts src/secrets.ts` until Part 1.1 lands), `npm run typecheck && npm run lint && npm run format:check && npm test && npx tsx test/verify-conversation.ts`. All are free/no-network, ~30 s. Never run `eval -- --go` in CI unless as a manually triggered, budget-capped job.
- Pulling Part 3.3 forward (it's cheap) would give Claude cloud sessions an external check on their PRs and make branch protection meaningful.
- Optional: a Claude code-review GitHub Action or using `/code-review` before merging; the repo's `verify-conversation-loop` skill already acts as a domain-specific reviewer for `src/agent.ts`.

### Gaps
- I did not check repository settings beyond branch protection (e.g. installed GitHub Apps).

## Cost safety for billed commands

### Takeaway
Billed paths are well guarded in code (eval scripts default to dry-run, `--go` opt-in, `--max-usd` default $5 cap with dearest-price fallback), but the "never run billed commands" rule is prose-only in CLAUDE.md; there is no permission deny/ask rule for `npm run dev` or `--go`.

### Cited Findings
- Repo: `evals/run.ts:34-38` (`go` default false, `max-usd` default "5"), `:68-70` dry-run exit, `:81` loop stops when `spent >= maxUsd`, `:160` "Stopped at the $X cap"; `evals/cost.ts` `FALLBACK = PRICES.at(-1)!; // unknown model: assume the dearest here, so --max-usd still protects you`; `evals/check-judge.ts:23` requires `--go`. README marks each eval command free/billed (`README.md:56-62`).
- CLAUDE.md: "Never run billed commands (`dev` against the real API, `eval -- --go`, `eval:judge -- --go`) unless asked."
- `.claude/settings.json` contains only `enabledPlugins` — no `permissions` block.
- Article: "For a rule you don't want left to Claude's judgment, use a hook, a deny rule, or a managed setting. `CLAUDE.md` is for guidelines"; example `"ask": ["Bash(git push *)"]`; for spend: "`--max-turns` or `--max-budget-usd` with `-p`, a spend limit you've set" — [Article](https://code.claude.com/docs/en/best-practices)
- Plan Part 2.7 "Money guards" (Console monthly spend limit, GCP budget alert) is unstarted (`docs/plan.md:92-96`).

### Inferences
- Suggested: add `permissions.ask` (not deny, since the user sometimes asks for them) for `Bash(npm run dev*)`, `Bash(npm run eval* --go*)`, `Bash(npm run eval:judge* --go*)`, `Bash(npx tsx evals/run.ts*--go*)` in `.claude/settings.json` so the harness, not memory, gates billed calls. Note `npm run dev` itself isn't billed until a request is sent; it's the `phone` client that triggers calls.
- Worth keeping: dry-run-by-default + `--max-usd` is exactly the article's "what stops it?" idea applied to the app's own eval harness.
- Also `.env*`/`src/secrets.ts` are CLAUDE.md "must stay gitignored" rules; a `deny: ["Read(./src/secrets.ts)", "Read(./.env*)"]` would make the health-data/secrets rules deterministic (intersects the CLAUDE.md audit).

### Gaps
- Whether a Console spend limit exists on the dev key is unknown (not in repo).

## README/docs as context for Claude

### Takeaway
README (73 lines) and docs/ give a clear map, commands, and the free-vs-billed split; CLAUDE.md links rather than duplicates them. Minor drift: README tells you to copy secrets only for billed runs, but tests need it too; skill's timing (~5 s) vs observed 9 s.

### Cited Findings
- `README.md:28-35` file table (`test/` "Mocked tests (no network, free)", `evals/` "Evals against the real model (billed)"); `:37-45` Development: `npm install`, `typecheck`, `npm test`; `:47` secrets copy note tied to billed runs. `docs/README.md` indexes the 4 docs with "start here" on plan.md.
- Article: "Only write down what Claude can't find by reading the repo, or what it would otherwise spend time rediscovering every session"; "Describe your architecture and file layout in CLAUDE.md" is listed under "What you can stop doing" — [Article](https://code.claude.com/docs/en/best-practices)
- CLAUDE.md links the iPhone-app repo for tool handlers/data models and says a local checkout may be in `CLAUDE.local.md` (gitignored) — information Claude cannot find in this repo.

### Inferences
- Docs are appropriately "what Claude can't see" (decisions, deploy, other repo). README `Development` should add the secrets stub step (or Part 1.1 removes the need). Plan Part 3.5 "Rewrite README.md" is open.

### Gaps
- None significant.

## Headless / parallel Claude usage support

### Takeaway
The repo is already used by parallel Claude cloud sessions (claude/* branches, Claude-Session trailers, a cloud setup script), but scaffolding for headless/parallel work is thin: no `.worktreeinclude`, setup script doesn't install deps or the secrets stub, no `claude -p` scripts, and no enforced checks for unattended runs.

### Cited Findings
- Repo: branches `claude/dreamy-ritchie-8bbr8m` (merged PR #2), `claude/blissful-hawking-fevxys`; commits `012f2b5`/`0c9e263` authored by Claude with `Claude-Session` URLs. `scripts/cloud-setup` installs the pstack plugin pinned to a commit sha ("Never fails", always exit 0) but runs no `npm ci`. `.claude/rules/pstack-models.md` configures model/effort per role for the pstack plugin (fan-out "defaults: 3").
- Article: parallel sessions via `claude -w <name>` worktrees; "list the gitignored files you need in a `.worktreeinclude`... Keep the list to small files"; "keep the install command in CLAUDE.md"; `claude -p` with `--allowedTools`, `--permission-mode dontAsk`, `--max-turns`, `--output-format json`; unattended checklist: done-definition, self-check, allowed scope, caps, human sign-off; "A second session also works as an independent reviewer" — [Article](https://code.claude.com/docs/en/best-practices)
- Article on subagents: "Subagents are still great for parallel work, keeping noisy output out of your way, and independent review, but each of those costs extra tokens"; "Use subagents to protect your context window" is listed as outdated advice — [Article](https://code.claude.com/docs/en/best-practices)

### Inferences
- Concrete additions: `.worktreeinclude` containing `src/secrets.ts` and `CLAUDE.local.md` (small gitignored files, until Part 1.1); add `npm ci` (+ stub secrets) to the cloud environment setup so Husky/tests work in cloud sessions; optionally a `scripts/` example of a budget-capped headless check (`claude -p ... --max-turns N --max-budget-usd X`), though for a solo repo this is optional.
- The plan's independent parts (e.g. 1.2 build fix, 1.6 retention, 3.3 CI) are natural candidates for parallel worktree sessions; parts touching `src/agent.ts`/`server.ts` (1.1, 1.3, 1.4, 1.5) conflict and should be serialized.
- The `verify-conversation-loop` skill + checker is a strong "independent reviewer" for the riskiest file; keep it, and add its command to CI.
- Article's `/clear` between tasks aligns with CLAUDE.md "Work one part at a time" — a one-line hint "start a fresh session per plan part" would make that explicit (optional).

### Gaps
- No session transcripts were available to confirm how often the user uses `/clear`, subagents, plan mode, or `claude -p`.
- Side effect of my run: I installed `node_modules/` in the repo with `npm ci --ignore-scripts` (gitignored; no hooks installed, no tracked files changed). All check runs that needed `src/secrets.ts` were done in a scratch copy at `/tmp/claude-0/s/475250749889/scratchpad/repo`, not in the repo.
