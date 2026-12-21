# Strong guidance, missing enforcement, broken first run

**Health-Tracker-Agent is ahead of most repositories on what the current Claude Code best-practices article calls "telling Claude what it can't see" and "giving it a check to run". Its weak point is that it enforces none of its own hard rules, and a fresh checkout cannot run the checks it advertises.** The article ([Best practices](https://code.claude.com/docs/en/best-practices)) was recently rewritten around four failure modes: missing information, no way for Claude to check its work, rules that can't bend being left to the model, and defaults that cost too much time or money. On the first two the repo does well. Its 53-line `CLAUDE.md` holds almost nothing but non-obvious facts, the tests are mocked and free, and the `verify-conversation-loop` skill is a model example of a project skill. On the third failure mode it does poorly. `.claude/settings.json` only enables a plugin, so every "never" and "must" in `CLAUDE.md` (billed commands, secrets, `--no-verify`, "run tests after every change") depends on Claude remembering it. The most urgent problem is practical, though. **On a fresh checkout, `npm test`, `npm run typecheck`, `npm run lint` and `npm run eval` all fail**, because `src/agent.ts` imports the gitignored `src/secrets.ts`. The Husky pre-commit hook also never gets installed in cloud sessions, which is how an unformatted `.claude/rules/pstack-models.md` got committed and now fails `format:check`. Every cloud session, worktree and future CI job runs into the first problem, so it is the place to start.

## A fresh checkout fails every advertised check

The article's most direct advice is that "the single most useful line in your CLAUDE.md is the command that runs" a pass/fail check ([Best practices](https://code.claude.com/docs/en/best-practices)). `CLAUDE.md` follows it: it lists `npm run typecheck`, `npm run lint`, `npm run format` and `npm test` ("mocked tests, no network, free: run after every change"). The commands only work if a file exists that the repo deliberately leaves out. `src/agent.ts:4` imports `./secrets.js`, and `.gitignore` excludes `src/secrets.ts`. In a fresh clone (after `npm ci --ignore-scripts`), the research run saw **`npm test` fail with `ERR_MODULE_NOT_FOUND`, `typecheck` fail with `TS2307: Cannot find module './secrets.js'`, and `lint` report three cascading `no-unsafe-assignment` errors** at `src/agent.ts:12-13`. `README.md:47` tells developers to copy `src/secrets.example.ts` only for _billed_ runs, and `CLAUDE.md` says nothing about it. The one tool that does pass is `test/verify-conversation.ts`, and only because lines 95–106 copy `src/` to a scratch directory and write their own stub. So Claude's first "run the tests" in any new environment fails, and Claude has to rediscover the fix every session. That is exactly the "rediscover the same fact every session" failure the article opens with ([Best practices](https://code.claude.com/docs/en/best-practices)).

With the stub in place, everything passes and is cheap. In a scratch copy with `ANTHROPIC_BASE_URL` pointed at a dead port, **`npm test` passed in 13.1 s, of which 11.9 s was the PGlite Postgres test**. Typecheck took 1.3 s, lint 3.8 s, and the exhaustive checker 9.2 s ("127321 requests checked from 4351 states"). `docs/plan.md` Part 1.1 already fixes this permanently: drop the `./secrets.js` import and read config from env vars. Until that lands, there are three cheap bridges. Add one line to `CLAUDE.md` (`cp src/secrets.example.ts src/secrets.ts` before running checks). List `src/secrets.ts` in a `.worktreeinclude`, which the article recommends because "a worktree is a fresh checkout, which means gitignored files like `.env` aren't there" ([Best practices](https://code.claude.com/docs/en/best-practices)). Or have the tests stub the module the way the verifier already does.

The second half of the problem is formatting. `.husky/pre-commit` runs `npx lint-staged` (`eslint --fix` plus `prettier --write`), but Husky is installed by `npm`'s `prepare` script. A cloud session that never runs `npm install` has no `core.hooksPath`, so the hook silently doesn't run. `scripts/cloud-setup` only installs the pstack plugin and never runs `npm ci`. As a result, **commit `0c9e263`, authored by a Claude cloud session, added `.claude/rules/pstack-models.md` unformatted, and `npm run format:check` fails on it today**. The article's answer to "always run the formatter after editing" is a Claude Code `PostToolUse` hook on `Edit|Write`, because "whether Claude remembers the rule no longer matters, because Claude isn't the one running it" ([Best practices](https://code.claude.com/docs/en/best-practices)). Unlike a git hook, a Claude Code hook in `.claude/settings.json` lives in the repo and doesn't depend on `npm install` having run. One caveat: in Anthropic-hosted multi-repo sessions only `enabledPlugins` and `extraKnownMarketplaces` are read from a repo's `.claude/settings.json` ([Settings](https://code.claude.com/docs/en/settings)). So the more robust fix for cloud sessions is also to add `npm ci` to the cloud environment's setup, then run `npx prettier --write .claude/rules/pstack-models.md` once.

## Every hard rule lives in prose, none in config

The central idea of the rewritten article is the split between non-deterministic instructions (prompt, `CLAUDE.md`, skills: "Claude is allowed to decide a guideline doesn't apply") and deterministic ones (hooks, deny rules, managed settings, tests, CI). Its rule of thumb: "your 'never' rules belong in deny rules or hooks", because auto mode, now the default, is a classifier that "can be wrong" ([Best practices](https://code.claude.com/docs/en/best-practices)). In this repo `.claude/settings.json` is five lines long: `{"enabledPlugins": {"pstack@cursor-plugins": true}}`. **It has no `permissions`, no `hooks`, and no `.claude/agents/`.** That leaves several non-negotiable rules as prose only. Billed commands are covered by `CLAUDE.md`'s "Never run billed commands … unless asked". Secret files are covered by "`src/secrets.ts` and `.env*` are gitignored and must stay that way". Committing has "don't bypass it with `--no-verify`", and testing has "run after every change". Nothing in the article objects to the wording. It objects to leaving rules like these to the model.

The mapping onto config is direct. The article's examples use `deny` for files Claude must never read, such as `"Read(./.env)"`, `"Read(./secrets/**)"`, and `ask` for actions that need a human, such as `"Bash(git push *)"`. It notes that **deny rules "hold in every permission mode, including auto and `bypassPermissions`"** ([Best practices](https://code.claude.com/docs/en/best-practices)). For this repo, the billed commands fit `ask` better than `deny`, because the rule says "unless asked". The article's "Stop hook" example, `tsc --noEmit 1>&2 || exit 2`, matches the repo's "run after every change" instruction almost word for word. It sits on the article's strictness ladder above in-prompt requests and `/goal`, and exit code 2 sends Claude back to fix the failure ([Best practices](https://code.claude.com/docs/en/best-practices)). The article also warns against overdoing it: "keep the enforced set small … If you ever find yourself at forty of them, most are probably preferences" ([Best practices](https://code.claude.com/docs/en/best-practices)). The right size here is about a dozen rules, not a policy framework. Two limits apply. Permission rules "match tool calls, not intent", so a script that opens `src/secrets.ts` bypasses a `Read` deny ([Best practices](https://code.claude.com/docs/en/best-practices)). And the strongest guard against billed calls is keeping `ANTHROPIC_API_KEY` out of Claude's session environment entirely.

The repo already does enforcement well in one place, inside its own code, and it is worth keeping. The eval harness is dry-run by default, needs an explicit `--go`, and caps spend at `--max-usd` (default $5). Its cost table falls back to the most expensive price "so --max-usd still protects you" (`evals/run.ts:34-38`, `evals/cost.ts`). That is the article's "what stops it?" question for unattended runs, applied to the app's own billed tooling ([Best practices](https://code.claude.com/docs/en/best-practices)).

## The context layer already follows the article's "write only what Claude can't see" test

The article's two-question test for every `CLAUDE.md` line is "Could it find this by reading the code? Would it actually go and look? If both are yes, leave it out." It says the file should hold the exact check commands, places where the code misleads, decisions that aren't in the repo, and anything corrected twice ([Best practices](https://code.claude.com/docs/en/best-practices)). The memory docs set a target of **under 200 lines** ([Memory](https://code.claude.com/docs/en/memory)). At **53 lines and 2,806 bytes**, this `CLAUDE.md` reads as if it was already pruned to that standard. Its strongest lines are ones Claude cannot infer from this repo. The cross-repo pointer to the iPhone app says where the tool handlers and data models live and that `src/tools.ts` schemas must match them. The free/billed annotations on each command are a gotcha in exactly the article's sense. The agent-loop invariants (byte-identical `SYSTEM`/`TOOLS` for prompt caching, the transcript as the only state, `tool_use`/`tool_result` pairing, `WRITE_TOOLS`) are "why the code looks like this" decisions a model would otherwise "simplify" away. The file avoids every anti-pattern on the article's "what you can stop doing" list: no architecture tour, no IMPORTANT or ALL CAPS, no "think hard" or "don't be lazy" rituals ([Best practices](https://code.claude.com/docs/en/best-practices)). It links to `README.md` and `docs/plan.md` rather than `@import`ing them, which keeps the 138-line plan out of every session. Imports "don't reduce context cost" ([Memory](https://code.claude.com/docs/en/memory)). Machine-specific facts go to a gitignored `CLAUDE.local.md` (`.gitignore:8`), exactly as the article prescribes.

The gaps are small. The article asks for "how to run a single test file" ([Best practices](https://code.claude.com/docs/en/best-practices)). `npm test` chains four files, so the line to add is `npx tsx test/<file>.ts`, plus `npx tsx test/verify-conversation.ts`, which is not part of `npm test` and is mentioned nowhere in `CLAUDE.md`. "Imports use the `.js` extension (NodeNext)" fails the two-question test, because it is visible in `tsconfig.json` and every import, and `tsc` enforces it. The production-stack line duplicates `README.md` and `docs/decisions.md`. Neither line is costly, but both are candidates for the cuts `/doctor` would suggest.

The rules folder is the one place where context is wasted. `.claude/rules/pstack-models.md` is configuration for a third-party plugin (model and effort per pstack role), not a project instruction. It has `#` comment lines instead of `paths:` frontmatter, so it "loads at launch with the same priority as `.claude/CLAUDE.md`" in every contributor's session ([Memory](https://code.claude.com/docs/en/memory)). The article reserves `.claude/rules/` for instructions scoped with `paths:` to one part of the codebase ([Best practices](https://code.claude.com/docs/en/best-practices)). The commit gives a legitimate reason ("Kept in the repo so cloud sessions keep it"), and the cost is only 13 lines. Still, it is personal tooling preference committed to a public repo. Similarly, `enabledPlugins` turns the plugin on "for everyone in the repository" but "doesn't install them" ([Settings reference](https://code.claude.com/docs/en/settings-reference)). Without an `extraKnownMarketplaces` entry for `cursor-plugins`, the line does nothing for any other collaborator.

## The verification skill is the repo's best asset

`.claude/skills/verify-conversation-loop/SKILL.md` (83 lines) matches the article's description of a skill: "a procedure or a piece of team knowledge" that costs only its name and description until used, and records only "what Claude can't find on its own" ([Best practices](https://code.claude.com/docs/en/best-practices)). Its description puts the trigger first, as the skills docs ask ([Skills](https://code.claude.com/docs/en/skills)). It names the files (`src/agent.ts`, `src/store.ts`, retry rules in `src/contract.ts`) and the symptoms (409, duplicated message, stuck conversation, lost tool outcome). The body gives a free pass/fail command, explains which past bugs each property catches, says "Do not simplify the fixes away" and "Never loosen a property to make it pass", and states what the checker does not cover. Its staleness guard holds: the `git hash-object` values it records for the three files match HEAD. Its commands have no side effects, so leaving model invocation on is correct. The article reserves `disable-model-invocation: true` for side-effecting workflows ([Best practices](https://code.claude.com/docs/en/best-practices)).

The surrounding scaffolding is just as worth keeping. `test/mock.ts` replaces the SDK call ("no network, no API key, no cost"). The Postgres store is tested against in-process PGlite. `test/evals.test.ts` tests the eval graders themselves: "33 gold runs pass, a do-nothing agent and 10 planted mistakes are caught". `docs/plan.md` plus `docs/production-changes.md` works much like the article's "interview me → SPEC.md → fresh session" pattern, a written definition of done that a reviewer can check the diff against ([Best practices](https://code.claude.com/docs/en/best-practices)). Two things would improve it. Most plan parts lack an explicit "Done when:" line, though Part 1.7's "`npm run typecheck && npm test` green" shows the format. And the progress log has only two rows, both from 2026-12-17, so it records nothing about the later loop bug fixes.

What is missing is the last rung of the article's ladder, the external, human-controlled "last word". **There is no `.github/` directory and no CI** (plan Part 3.3 is unstarted). `gh api …/branches/main/protection` returns "Branch not protected", even though Claude cloud sessions already push `claude/*` branches and open PRs. The article puts CI, branch protection and "a person approving the merge" in the deterministic column, and says to "protect `main` with a GitHub branch rule the task can't bypass" before running Claude unattended ([Best practices](https://code.claude.com/docs/en/best-practices)). A CI job running every free check takes about 30 s. That makes Part 3.3 cheap enough to pull forward, and it is what makes branch protection worth turning on.

## Scorecard: article items mapped to repo status

Each row links to the section of the [Best practices](https://code.claude.com/docs/en/best-practices) article that explains why the item matters (sections as of 2026-12-21).

| Article item                                                 | Where the article explains it                                                                                                                                                                                                                                                                                  | Repo status              | Evidence                                                                        |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------- |
| CLAUDE.md short (<200 lines), only non-inferable facts       | [Keep CLAUDE.md short](https://code.claude.com/docs/en/best-practices#keep-claude-md-short) (200-line target via the [memory guide](https://code.claude.com/docs/en/memory#write-effective-instructions))                                                                                                      | ✅ Aligned               | 53 lines; cross-repo pointer, loop invariants, privacy rules                    |
| Exact test/typecheck/lint commands in CLAUDE.md              | [Keep CLAUDE.md short](https://code.claude.com/docs/en/best-practices#keep-claude-md-short), [Give Claude a check to run](https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run)                                                                                                           | ✅ Aligned               | Commands block with free/billed notes                                           |
| How to run a single test file                                | [Keep CLAUDE.md short](https://code.claude.com/docs/en/best-practices#keep-claude-md-short)                                                                                                                                                                                                                    | ❌ Missing               | `npm test` chains 4 files; no `npx tsx test/<file>.ts` line                     |
| No architecture tour, no IMPORTANT/ALL CAPS, no "think hard" | [What you can stop doing](https://code.claude.com/docs/en/best-practices#what-you-can-stop-doing)                                                                                                                                                                                                              | ✅ Aligned               | None present                                                                    |
| Lines Claude can infer are cut                               | [Tell Claude what it can't see](https://code.claude.com/docs/en/best-practices#tell-claude-what-it-cant-see) ("Could it find this by reading the code?")                                                                                                                                                       | 🟨 Mostly                | NodeNext `.js` line and stack line are redundant                                |
| Personal facts in gitignored `CLAUDE.local.md`               | [Keep CLAUDE.md short](https://code.claude.com/docs/en/best-practices#keep-claude-md-short) (last paragraph)                                                                                                                                                                                                   | ✅ Aligned               | `.gitignore:8`, referenced in backticks                                         |
| `.claude/rules/` scoped with `paths:`                        | [Scope rules to one part of the codebase](https://code.claude.com/docs/en/best-practices#scope-rules-to-one-part-of-the-codebase)                                                                                                                                                                              | ❌ Off-pattern           | Only rule is unscoped plugin config, always loaded                              |
| Procedures and team knowledge in skills                      | [Put team procedures in skills](https://code.claude.com/docs/en/best-practices#put-team-procedures-in-skills)                                                                                                                                                                                                  | ✅ Exemplary             | `verify-conversation-loop`                                                      |
| Side-effecting workflows use `disable-model-invocation`      | [Put team procedures in skills](https://code.claude.com/docs/en/best-practices#put-team-procedures-in-skills)                                                                                                                                                                                                  | ➖ N/A today             | No deploy skill yet; `docs/deploy.md` is a candidate                            |
| Pass/fail check exists                                       | [Give Claude a check to run](https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run)                                                                                                                                                                                                        | ✅ Strong                | Mocked tests, PGlite, grader self-tests, model checker                          |
| Check runs on a fresh checkout / worktree                    | [Run sessions in parallel](https://code.claude.com/docs/en/best-practices#run-sessions-in-parallel) (fresh checkouts lack gitignored files)                                                                                                                                                                    | ❌ Broken                | gitignored `src/secrets.ts` breaks test, typecheck, lint, eval                  |
| `.worktreeinclude` / install command for fresh checkouts     | [Run sessions in parallel](https://code.claude.com/docs/en/best-practices#run-sessions-in-parallel)                                                                                                                                                                                                            | ❌ Missing               | No `.worktreeinclude`; cloud setup skips `npm ci`                               |
| Stop hook enforcing checks                                   | [Enforce the check with a Stop hook](https://code.claude.com/docs/en/best-practices#enforce-the-check-with-a-stop-hook)                                                                                                                                                                                        | ❌ Missing               | No hooks in settings                                                            |
| Formatter enforced deterministically                         | [Enforce steps with hooks](https://code.claude.com/docs/en/best-practices#enforce-steps-with-hooks)                                                                                                                                                                                                            | 🟨 Partial               | Husky works locally, inactive in cloud; `pstack-models.md` fails `format:check` |
| `deny` rules for secret files                                | [Limit access with permission rules and the sandbox](https://code.claude.com/docs/en/best-practices#limit-access-with-permission-rules-and-the-sandbox)                                                                                                                                                        | ❌ Missing               | Prose only                                                                      |
| `ask`/`deny` for billed or forbidden commands                | [Enforce the rules that can't have exceptions](https://code.claude.com/docs/en/best-practices#enforce-the-rules-that-cant-have-exceptions), [Limit access with permission rules and the sandbox](https://code.claude.com/docs/en/best-practices#limit-access-with-permission-rules-and-the-sandbox)            | ❌ Missing               | Prose only (`--go`, `dev`, `--no-verify`)                                       |
| Enforced set kept small                                      | [Choose who a rule applies to](https://code.claude.com/docs/en/best-practices#choose-who-a-rule-applies-to) (last paragraph)                                                                                                                                                                                   | ✅ Trivially             | Zero rules today                                                                |
| Read-only reviewer subagent (`tools: Read, Grep, Glob`)      | [Know what subagents cost](https://code.claude.com/docs/en/best-practices#know-what-subagents-cost)                                                                                                                                                                                                            | ❌ Missing               | No `.claude/agents/`                                                            |
| Spec / definition of done                                    | [Brainstorm with Claude first](https://code.claude.com/docs/en/best-practices#brainstorm-with-claude-first), [Review against your spec](https://code.claude.com/docs/en/best-practices#review-against-your-spec)                                                                                               | 🟨 Partial               | `plan.md` + `production-changes.md`; few "done when" lines                      |
| CI runs the same checks                                      | [Deterministic and non-deterministic instructions](https://code.claude.com/docs/en/best-practices#deterministic-and-non-deterministic-instructions) ("When it's done" row)                                                                                                                                     | ❌ Missing               | No `.github/`; plan Part 3.3 unstarted                                          |
| Branch protection / human last word                          | [Deterministic and non-deterministic instructions](https://code.claude.com/docs/en/best-practices#deterministic-and-non-deterministic-instructions) ("Who has the last word" row), [Start runs on a schedule or an event](https://code.claude.com/docs/en/best-practices#start-runs-on-a-schedule-or-an-event) | ❌ Missing               | `main` not protected                                                            |
| Budget caps for billed runs                                  | [Let Claude run without you](https://code.claude.com/docs/en/best-practices#let-claude-run-without-you) ("What stops it?")                                                                                                                                                                                     | ✅ Aligned (in app code) | `--go` opt-in, `--max-usd` $5 default, dearest-price fallback                   |
| CLI over MCP; no unused MCP                                  | [Connect the tools Claude needs](https://code.claude.com/docs/en/best-practices#connect-the-tools-claude-needs)                                                                                                                                                                                                | ✅ Aligned               | No `.mcp.json`; `gh` covers the app repo                                        |
| Committed plugin config usable by teammates                  | [Choose who a rule applies to](https://code.claude.com/docs/en/best-practices#choose-who-a-rule-applies-to) (committed `.claude/settings.json` applies to everyone); not covered directly by the article                                                                                                       | 🟨 Partial               | `enabledPlugins` without `extraKnownMarketplaces`                               |

## Prioritized changes, with what to leave alone

| Priority   | Change                                                                                                                                                                                                                                                                  | Files                                                                       | Why (article failure mode)                         | Prompt                                                                                        |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **High**   | Make checks run on a fresh checkout: land plan Part 1.1 (drop `./secrets.js`, read env); until then add `cp src/secrets.example.ts src/secrets.ts` to CLAUDE.md Commands and README Development, and/or list `src/secrets.ts` in `.worktreeinclude`                     | `src/agent.ts`, `CLAUDE.md`, `README.md:47`, new `.worktreeinclude`         | No way to check work; rediscovery every session    | [Prompt 1](#prompt-1-make-checks-run-on-a-fresh-checkout)                                     |
| **High**   | Install deps in cloud sessions (`npm ci` in the cloud environment setup) and fix the existing violation with `npx prettier --write .claude/rules/pstack-models.md`                                                                                                      | `scripts/cloud-setup` / environment setup, `.claude/rules/pstack-models.md` | Unbendable rule left to a hook that never installs | [Prompt 2](#prompt-2-install-dependencies-in-cloud-sessions-and-fix-the-formatting-violation) |
| **High**   | Add `permissions` to settings: `deny` `Read(./.env)`, `Read(./.env.*)`, `Read(./src/secrets.ts)`, `Bash(git commit --no-verify*)`; `ask` `Bash(npm run dev*)`, `Bash(npm run eval*--go*)`, `Bash(npm run eval:judge*)`, `Bash(npm run phone*)`; `allow` the free checks | `.claude/settings.json`                                                     | Unbendable rules left to the model                 | [Prompt 3](#prompt-3-enforce-the-hard-rules-with-permission-rules)                            |
| **Medium** | Stop hook: `npm run typecheck 1>&2 \|\| exit 2` (add `npm test` if the ~13 s is acceptable, or create a ~1.5 s `test:fast` without PGlite)                                                                                                                              | `.claude/settings.json`, `package.json`                                     | "Said done but wasn't"                             | [Prompt 4](#prompt-4-add-a-stop-hook-that-runs-the-checks)                                    |
| **Medium** | Optional `PostToolUse` Prettier hook on `Edit\|Write`, per the article's example                                                                                                                                                                                        | `.claude/settings.json`                                                     | Formatting independent of git hooks                | [Prompt 5](#prompt-5-format-files-after-every-edit-with-a-posttooluse-hook)                   |
| **Medium** | Minimal CI: Node 22, `npm ci`, stub secrets, typecheck + lint + `format:check` + `npm test` + `verify-conversation`; then protect `main` (PR + status checks)                                                                                                           | new `.github/workflows/ci.yml`, GitHub settings                             | Deterministic "last word"                          | [Prompt 6](#prompt-6-add-minimal-ci-and-protect-main)                                         |
| **Medium** | Add `npm run verify` for the checker, and list it plus the single-file test command in CLAUDE.md                                                                                                                                                                        | `package.json`, `CLAUDE.md`                                                 | Make the strongest check discoverable by command   | [Prompt 7](#prompt-7-make-the-strongest-check-discoverable-by-command)                        |
| **Low**    | Read-only `privacy-reviewer` subagent (`tools: Read, Grep, Glob`): no logged message content, owner-scoped queries, `WRITE_TOOLS` drift, schema parity with the app; "skip style". Or rely on built-in `/security-review` and `/code-review`                            | new `.claude/agents/privacy-reviewer.md`                                    | Independent reviewer for health-data invariants    | [Prompt 8](#prompt-8-add-a-read-only-privacy-reviewer-subagent)                               |
| **Low**    | Decide on pstack config: move to user scope, or keep and document it as personal; add `extraKnownMarketplaces` or drop `enabledPlugins`                                                                                                                                 | `.claude/rules/pstack-models.md`, `.claude/settings.json`                   | Always-loaded context; inert team setting          | [Prompt 9](#prompt-9-decide-what-to-do-with-the-pstack-plugin-configuration)                  |
| **Low**    | Trim CLAUDE.md: drop the NodeNext `.js` line, consider dropping the stack line; run `/doctor prompt-audit` periodically                                                                                                                                                 | `CLAUDE.md`                                                                 | Every line costs attention                         | [Prompt 10](#prompt-10-trim-claudemd)                                                         |
| **Low**    | Add "Done when:" lines to plan parts, and widen or clarify the progress-log rule ("merged" vs "done")                                                                                                                                                                   | `docs/plan.md`                                                              | Definition of done for sessions and `/goal`        | [Prompt 11](#prompt-11-add-done-when-lines-to-the-plan)                                       |
| **Low**    | Add `paths:` to the skill frontmatter for `src/agent.ts`, `src/store.ts`, `src/contract.ts`                                                                                                                                                                             | `.claude/skills/verify-conversation-loop/SKILL.md`                          | Surfaces the check when those files are touched    | [Prompt 12](#prompt-12-scope-the-verification-skill-to-the-files-it-covers)                   |
| **Later**  | `deploy` skill with `disable-model-invocation: true` wrapping `docs/deploy.md` once Phase 2 starts                                                                                                                                                                      | new `.claude/skills/deploy/SKILL.md`                                        | Side-effecting workflow only a human starts        | [Prompt 13](#prompt-13-add-a-deploy-skill-that-only-a-person-can-start-later)                 |

Several things should stay as they are. These include the cross-repo pointer and the free/billed annotations in `CLAUDE.md`, the agent-loop and privacy invariants, the plain links (not imports) to `README.md` and `docs/`, and the `CLAUDE.local.md` convention. The `verify-conversation-loop` skill and its checker should stay unchanged. So should the mocked SDK, the PGlite store test and the grader self-tests with planted mistakes. The eval harness's dry-run default and `$5` cap, the small set of docs kept out of `CLAUDE.md`, the descriptive commit messages with Claude attribution trailers, and the absence of MCP servers also fit the article.

There are limits to this review. No session transcripts were available. The advice to move rules into hooks rests on what kind of rule each line is, not on observed cases where Claude ignored it. The article itself says to promote a rule only when Claude keeps missing it ([Best practices](https://code.claude.com/docs/en/best-practices)). The billed-command and secret-file rules justify enforcement on stakes alone. "Run tests after every change" may not, if Claude already reliably does it. The pstack marketplace's origin and trustworthiness were not assessed.

## Prompts to implement each fix

Each prompt below matches one row of the table above (see the **Prompt** column). Each one stands alone: paste it into a new Claude Code session on this repo. It gives the problem, the evidence, the article sections that explain why the fix matters, what to change, and when it counts as done. Every prompt assumes the agent follows `CLAUDE.md` (free checks only, no billed commands, update `docs/plan.md` and `docs/decisions.md` when they apply).

Order matters for a few of them. Do Prompt 1 first: Prompts 4 and 6 run the checks and fail on a fresh checkout until it lands. Prompts 3, 4 and 5 all edit `.claude/settings.json`, so run them one after another, not in parallel.

### Prompt 1: Make checks run on a fresh checkout

```text
Problem: on a fresh checkout of this repo, `npm test`, `npm run typecheck`, `npm run lint` and `npm run eval` all fail. `src/agent.ts:4` imports `./secrets.js`, and `src/secrets.ts` is gitignored (only `src/secrets.example.ts` is committed). Typecheck fails with TS2307 "Cannot find module './secrets.js'", tests fail with ERR_MODULE_NOT_FOUND, and lint reports cascading no-unsafe-assignment errors at `src/agent.ts:12-13`. Only `test/verify-conversation.ts` passes, because lines 95-106 copy `src/` to a scratch directory and write their own stub. So every cloud session, worktree and future CI job starts with failing checks, and Claude has to rediscover the workaround each session.

Why it matters (Claude Code best practices):
- "Give Claude a check to run": a pass/fail check only helps if it runs. https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run
- "Tell Claude what it can't see": the article's first failure mode is Claude having "to rediscover the same fact at the start of every session". https://code.claude.com/docs/en/best-practices#tell-claude-what-it-cant-see
- "Run sessions in parallel": "a worktree is a fresh checkout, which means gitignored files like .env aren't there and dependencies aren't installed". Copy gitignored files with `.worktreeinclude` and put the install command in CLAUDE.md. https://code.claude.com/docs/en/best-practices#run-sessions-in-parallel

What to do:
1. Preferred, permanent fix: implement `docs/plan.md` Part 1.1 (Config from env). Read Part 1.1, section 1 of `docs/deploy.md` (it gives the target code: `new Anthropic({ timeout: 60_000, maxRetries: 2 })`, letting the SDK read the environment) and the matching entries in `docs/production-changes.md` and `docs/decisions.md` first, and follow them. Drop the `./secrets.js` import from `src/agent.ts` and read `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `ANTHROPIC_BASE_URL` from `process.env`, keeping the current behaviour where empty values fall back to the SDK defaults (at most one of apiKey and authToken is passed). Decide whether `src/secrets.example.ts` and the stub in `test/verify-conversation.ts` are still needed, and update `README.md` (around line 47) to match.
2. If Part 1.1 is too big for this change, apply a bridge instead and say so: add `cp src/secrets.example.ts src/secrets.ts` as the first line of the Commands block in `CLAUDE.md` and in README's Development section, and add a `.worktreeinclude` at the repo root listing `src/secrets.ts`.
3. Never put a real key anywhere. `src/secrets.ts` and `.env*` must stay gitignored.

Done when: in a clean clone (`git clone` into a scratch directory, `npm ci`, no `src/secrets.ts` created by hand), `npm run typecheck`, `npm run lint` and `npm test` all pass, and `npx tsx test/verify-conversation.ts` still passes. Show the commands and their output. If you did Part 1.1, tick its checkboxes, set its status in `docs/plan.md`, and add a dated progress-log row.
```

### Prompt 2: Install dependencies in cloud sessions and fix the formatting violation

```text
Problem: the Husky pre-commit hook (`.husky/pre-commit` runs `npx lint-staged`: `eslint --fix` and `prettier --write`) is installed by the `prepare` script, which only runs on `npm install`/`npm ci`. Cloud sessions never run either: the cloud environment's setup script is `scripts/cloud-setup`, which only installs the pstack plugin. So in cloud sessions `core.hooksPath` is unset and the hook silently never runs. That is how commit 0c9e263, made by a Claude cloud session, added `.claude/rules/pstack-models.md` unformatted; `npm run format:check` fails on it today.

Why it matters (Claude Code best practices):
- "Enforce steps with hooks": for "always run the formatter after editing", the point of enforcement is that "whether Claude remembers the rule no longer matters". A hook that never gets installed enforces nothing. https://code.claude.com/docs/en/best-practices#enforce-steps-with-hooks
- "Run sessions in parallel": a fresh checkout has no dependencies installed, so the install step must be part of setup. https://code.claude.com/docs/en/best-practices#run-sessions-in-parallel

What to do:
1. Run `npx prettier --write .claude/rules/pstack-models.md` and confirm `npm run format:check` passes.
2. Add an `npm ci` step to `scripts/cloud-setup` (the file whose contents are pasted into the cloud environment's setup script). Keep the script's existing contract: it must never exit non-zero, because a failing setup script stops the session from starting. Run `npm ci` from the repo directory, skip it with a warning if `package.json` isn't there, and only warn if it fails. Update the header comment so it says it also installs dependencies (which installs the Husky hook through `prepare`).
3. Do not change the pinned marketplace sha or the plugin list.
4. Tell me that I need to paste the updated script into the cloud environment's setup script myself; editing the file in the repo doesn't change the environment.

Done when: `npm run format:check` passes; `bash scripts/cloud-setup` run from a fresh clone installs `node_modules`, leaves `git config core.hooksPath` set to `.husky/_`, and exits 0 (also when `claude` is not on PATH); `npm test` still passes. Show the output.
```

### Prompt 3: Enforce the hard rules with permission rules

```text
Problem: `.claude/settings.json` contains only `enabledPlugins`. Every hard rule in `CLAUDE.md` is prose that Claude may decide doesn't apply: "Never run billed commands (`dev` against the real API, `eval -- --go`, `eval:judge -- --go`) unless asked", "`src/secrets.ts` and `.env*` are gitignored and must stay that way", and "don't bypass it with `--no-verify`".

Why it matters (Claude Code best practices):
- "Deterministic and non-deterministic instructions": CLAUDE.md is guidance the model weighs; hooks, deny rules and managed settings are what the harness always enforces. https://code.claude.com/docs/en/best-practices#deterministic-and-non-deterministic-instructions
- "Enforce the rules that can't have exceptions": "For a rule you don't want left to Claude's judgment, use a hook, a deny rule, or a managed setting." https://code.claude.com/docs/en/best-practices#enforce-the-rules-that-cant-have-exceptions
- "Limit access with permission rules and the sandbox": deny rules "hold in every permission mode", with the example `"deny": ["Read(./.env)", "Read(./.env.local)", "Read(./secrets/**)"]`. Permission rules match tool calls, not intent. https://code.claude.com/docs/en/best-practices#limit-access-with-permission-rules-and-the-sandbox
- "Choose who a rule applies to": committed `.claude/settings.json` applies to everyone; keep the enforced set small ("if you ever find yourself at forty of them, most are probably preferences"). https://code.claude.com/docs/en/best-practices#choose-who-a-rule-applies-to

What to do: add a `permissions` block to `.claude/settings.json`, keeping `enabledPlugins` as is. Check the exact rule syntax against https://code.claude.com/docs/en/permissions before writing it.
- deny: reading `./.env`, `./.env.*` and `./src/secrets.ts`; `git commit` with `--no-verify` (and `-n`).
- ask (not deny, because CLAUDE.md says "unless asked"): `npm run dev`, `npx tsx src/server.ts`/`tsx src/server.ts`, `npm run start`, `npm run eval` and `npm run eval:judge` when `--go` is present, `npm run phone` and `npm run phone:proxyman`. Free listing runs of `npm run eval` without `--go` should not prompt if the syntax allows that distinction; if it doesn't, say so and pick the safer option.
- allow: the free checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format`, `npm run format:check`, `npx tsx test/*`.
- Keep the set to about a dozen rules. Don't add preferences.
- In a short note in your reply (not in the repo), say what this can't catch: a script that reads `src/secrets.ts` itself, and that the strongest guard against billed calls is keeping `ANTHROPIC_API_KEY` out of the session's environment.

Done when: the JSON is valid, `npm test` still passes, and you've listed each rule with the CLAUDE.md line it enforces. Record the decision in `docs/decisions.md` if it fits that file's format.
```

### Prompt 4: Add a Stop hook that runs the checks

```text
Prerequisite: the checks must pass on a fresh checkout (Prompt 1). Confirm `npm run typecheck` passes first; if it fails because `src/secrets.ts` is missing, stop and tell me.

Problem: CLAUDE.md says "`npm test` ... run after every change", but nothing enforces it, so Claude can end a turn saying it's done when typecheck or tests fail. Measured times: typecheck 1.3 s, lint 3.8 s, `npm test` 13.1 s (11.9 s of that is the PGlite test in `test/store-postgres.test.ts`).

Why it matters (Claude Code best practices):
- "Enforce the check with a Stop hook": a Stop hook runs your script whenever Claude tries to end its turn and sends Claude back to work if it exits with code 2. The article's example is `tsc --noEmit 1>&2 || exit 2`. https://code.claude.com/docs/en/best-practices#enforce-the-check-with-a-stop-hook
- "Give Claude a check to run": the strictness ladder goes from asking in the prompt, to `/goal`, to a Stop hook enforced by Claude Code. https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run
- "Enforce steps with hooks": use `command` hooks, not `prompt`/`agent` hooks, for something that must always run. https://code.claude.com/docs/en/best-practices#enforce-steps-with-hooks

What to do:
1. Add a `Stop` hook to `.claude/settings.json` (keep everything already there) that runs `npm run typecheck 1>&2 || exit 2`. Check the hook JSON format against https://code.claude.com/docs/en/hooks.
2. Decide whether to include tests. Option A: add a `test:fast` script to `package.json` that runs the three fast test files (loop, edges, evals; about 1.5 s) and run it in the hook too. Option B: typecheck only. Recommend one with reasons; don't put the 13 s PGlite test in the hook.
3. Make sure the hook can't loop forever (check the `stop_hook_active` field in the hook input, per the hooks docs) and that it only uses free commands.
4. Add `test:fast` to the Commands block in CLAUDE.md if you create it.

Done when: break the types on purpose (in a scratch edit you then revert) and show the hook's command exits 2 with the error on stderr; with the code clean it exits 0; `npm test` passes.
```

### Prompt 5: Format files after every edit with a PostToolUse hook

```text
Problem: formatting is only enforced by the Husky pre-commit hook, which runs at commit time and isn't installed in cloud sessions (see commit 0c9e263, which committed an unformatted `.claude/rules/pstack-models.md`). The article's approach formats right after each edit inside the session, independent of git hooks.

Why it matters (Claude Code best practices):
- "Enforce steps with hooks": "Always run the formatter after editing" becomes a PostToolUse hook on Edit|Write; "whether Claude remembers the rule no longer matters, because Claude isn't the one running it". https://code.claude.com/docs/en/best-practices#enforce-steps-with-hooks
- "Choose who a rule applies to": hooks in committed `.claude/settings.json` apply to everyone; keep the enforced set small. https://code.claude.com/docs/en/best-practices#choose-who-a-rule-applies-to

What to do:
1. Add a `PostToolUse` hook to `.claude/settings.json` with matcher `Edit|Write` (keep everything already there) that reads the edited file path from the hook's JSON input and runs `npx prettier --write` on that one file, only for file types Prettier handles in this repo and respecting `.prettierignore`. Check the input format against https://code.claude.com/docs/en/hooks. Use `jq` only if it's guaranteed to be available; otherwise use `node -e`.
2. A formatter failure should not block the edit: print a warning to stderr and exit 0.
3. Keep the Husky pre-commit hook; this is in addition to it.

Done when: editing a `.ts` file with bad formatting through Claude's Edit tool leaves it formatted; a path Prettier ignores is left alone; `npm run format:check` and `npm test` pass.
```

### Prompt 6: Add minimal CI and protect main

```text
Prerequisite: the checks must pass on a fresh checkout (Prompt 1). If `src/secrets.ts` is still required, the workflow must copy `src/secrets.example.ts` to `src/secrets.ts` before running checks.

Problem: there is no `.github/` directory and no CI (`docs/plan.md` Part 3.3 is not started), and `main` has no branch protection, even though Claude cloud sessions already push `claude/*` branches and open PRs. Every free check together takes about 30 s, so CI is cheap.

Why it matters (Claude Code best practices):
- "Deterministic and non-deterministic instructions": in the "When it's done" row, tests, typecheck, a Stop hook and CI are the deterministic options; in "Who has the last word", branch protection and a person approving the merge replace "Claude's summary of what it did". https://code.claude.com/docs/en/best-practices#deterministic-and-non-deterministic-instructions
- "Start runs on a schedule or an event": "Before you leave a cloud scheduled task running, protect main with a GitHub branch rule the task can't bypass." https://code.claude.com/docs/en/best-practices#start-runs-on-a-schedule-or-an-event

What to do:
1. Read `docs/plan.md` Part 3.3 and follow anything it already decides.
2. Add `.github/workflows/ci.yml`: on pull_request and push to main; Node 22 with npm cache; `npm ci`; then `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npx tsx test/verify-conversation.ts`. No secrets and no network calls to Anthropic: never run `npm run dev`, `eval -- --go` or `eval:judge -- --go`. Set `permissions: contents: read`.
3. Branch protection is a GitHub setting, not a file. Don't change it yourself. Write out the exact settings for me to apply (require a PR, require the CI status check, no force pushes) or the `gh api` command, and wait for my go-ahead.
4. Tick Part 3.3's checkboxes, set its status, and add a dated progress-log row in `docs/plan.md`.

Done when: the workflow file is valid YAML, every step it runs passes locally in a clean clone, and the PR's CI run is green. Show the run.
```

### Prompt 7: Make the strongest check discoverable by command

```text
Problem: `npx tsx test/verify-conversation.ts`, the repo's exhaustive conversation-loop checker (about 9 s, free), isn't part of `npm test` and isn't mentioned in CLAUDE.md; only the `verify-conversation-loop` skill knows about it. CLAUDE.md also doesn't say how to run one test file, and `npm test` chains four files.

Why it matters (Claude Code best practices):
- "Keep CLAUDE.md short": the file should hold "the exact test, typecheck, and lint commands, and how to run a single test file". https://code.claude.com/docs/en/best-practices#keep-claude-md-short
- "Give Claude a check to run": "the single most useful line in your CLAUDE.md is the command that runs it". https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run

What to do:
1. Add `"verify": "tsx test/verify-conversation.ts"` to `package.json` scripts.
2. In the CLAUDE.md Commands block add two lines in the existing style, e.g. `npm run verify      # exhaustive loop checker, free, ~9 s: after touching agent/store/contract` and `npx tsx test/<file>.ts  # one test file`. Keep CLAUDE.md short; don't add explanations the skill already has.
3. Update the skill (`.claude/skills/verify-conversation-loop/SKILL.md`) to mention `npm run verify` without breaking its existing commands.

Done when: `npm run verify` passes, `npm test` passes, and CLAUDE.md grew by no more than three lines.
```

### Prompt 8: Add a read-only privacy reviewer subagent

```text
Context: this back-end stores health data (chat transcripts). Its invariants, from CLAUDE.md: never log message content; every conversation query is scoped to its `owner`; no secrets in code or commits; write tools stay in `WRITE_TOOLS` in `src/tools.ts`; tool schemas in `src/tools.ts` must match the iPhone app (https://github.com/gu7araujo/Health-Tracker-App). Two spots worth a look: `src/server.ts:51` (`console.error(err)`) and `src/agent.ts:81`, which logs API error messages.

Why it matters (Claude Code best practices):
- "Know what subagents cost": give a custom subagent in `.claude/agents/` only `tools: Read, Grep, Glob` and "it's a reviewer that can't edit anything", enforced by Claude Code. A fresh reviewer helps because it hasn't seen your reasoning. https://code.claude.com/docs/en/best-practices#know-what-subagents-cost
- "Review against your spec": ask the reviewer for gaps that affect correctness and to "skip style"; otherwise it always finds something. https://code.claude.com/docs/en/best-practices#review-against-your-spec

What to do:
1. Create `.claude/agents/privacy-reviewer.md` with frontmatter `name`, a `description` that says when to use it (reviewing diffs that touch `src/`, before merging), and `tools: Read, Grep, Glob`. Check the format against https://code.claude.com/docs/en/sub-agents.
2. The body lists the invariants above as a checklist, tells it to review only the given diff or files, report only real violations with file:line, return a short summary, and skip style.
3. Run it once on the current `src/` and report what it finds, including whether the two logging spots can ever print transcript content. Don't fix findings in this change; list them.

Done when: the file exists, the agent runs with read-only tools, and you've reported its findings.
```

### Prompt 9: Decide what to do with the pstack plugin configuration

```text
Context: `.claude/rules/pstack-models.md` holds model settings for the third-party pstack plugin. It has no `paths:` frontmatter, so it loads into every session of everyone who works on this public repo. It was committed in 0c9e263 "so cloud sessions keep it". `.claude/settings.json` has `"enabledPlugins": {"pstack@cursor-plugins": true}` but no `extraKnownMarketplaces` entry, so other collaborators don't get the plugin; `scripts/cloud-setup` installs it for cloud sessions from a pinned commit of `cursor/plugins`.

Why it matters (Claude Code best practices):
- "Scope rules to one part of the codebase": `.claude/rules/` is for rules scoped with `paths:`; a rule without it loads in every session. https://code.claude.com/docs/en/best-practices#scope-rules-to-one-part-of-the-codebase
- "Keep CLAUDE.md short": every always-loaded line "takes a little of Claude's attention on every task". https://code.claude.com/docs/en/best-practices#keep-claude-md-short
- "Choose who a rule applies to": committed settings apply to everyone; personal ones belong in user or local settings. https://code.claude.com/docs/en/best-practices#choose-who-a-rule-applies-to

What to do: don't change anything yet. Write a short comparison of the options and recommend one:
A. Keep both, and add a one-line comment in the rule file and in README saying they're personal tooling.
B. Make the plugin work for everyone: add an `extraKnownMarketplaces` entry for `cursor-plugins` pinned like `scripts/cloud-setup` (check the format against https://code.claude.com/docs/en/settings).
C. Move the rule to user scope (`~/.claude/rules/`) and drop `enabledPlugins`, accepting that cloud sessions lose it unless `scripts/cloud-setup` writes the file.
For each, say what cloud sessions and other collaborators get. Then ask me which to apply.
```

### Prompt 10: Trim CLAUDE.md

```text
Context: CLAUDE.md is 53 lines and mostly good. Two lines fail the article's test: "Imports use the `.js` extension (NodeNext)." (visible in `tsconfig.json` and every import, and `tsc` enforces it) and "Production stack: Cloud Run `us-east4`, Secret Manager, Neon Postgres AWS `us-east-1`." (duplicates README and `docs/decisions.md`).

Why it matters (Claude Code best practices):
- "Tell Claude what it can't see": "Could it find this by reading the code? Would it actually go and look? If both are yes, leave it out." https://code.claude.com/docs/en/best-practices#tell-claude-what-it-cant-see
- "Keep CLAUDE.md short": every line takes attention on every task; `/doctor` suggests cuts and `/doctor prompt-audit` flags outdated or contradictory instructions. https://code.claude.com/docs/en/best-practices#keep-claude-md-short

What to do:
1. Remove the NodeNext line. For the stack line, check whether Claude would actually go and look in `docs/decisions.md` when it matters (e.g. when touching deploy or database code); remove it if yes, keep it if not, and say which and why.
2. Don't touch the cross-repo pointer, the free/billed notes on commands, the agent-loop rules or the privacy rules: those are exactly what the article says to keep.
3. Re-read the rest against the same test and list any other candidates without removing them.

Done when: the diff is only the removed line(s) and you've listed other candidates with reasons.
```

### Prompt 11: Add "Done when" lines to the plan

```text
Context: `docs/plan.md` tracks the production rollout. Most parts have no explicit definition of done; Part 1.7's "`npm run typecheck && npm test` green" shows the format. The progress log has only two rows (both 2026-12-17) and records nothing about later work such as the conversation-loop bug fixes, the Husky setup or the cloud-setup script.

Why it matters (Claude Code best practices):
- "Brainstorm with Claude first": a spec gives a build session "a written definition of done". https://code.claude.com/docs/en/best-practices#brainstorm-with-claude-first
- "Review against your spec": a reviewer checks the diff against the written plan. https://code.claude.com/docs/en/best-practices#review-against-your-spec
- "Give Claude a check to run": a done-condition can also be handed to `/goal`. https://code.claude.com/docs/en/best-practices#give-claude-a-check-to-run

What to do:
1. For each part in `docs/plan.md`, add one "Done when:" line that a reviewer or `/goal` can check: a command that passes, a file that exists, or an observable behaviour. Base each on what the part already says and on `docs/production-changes.md`; don't invent new scope.
2. Using `git log`, propose progress-log rows for work merged since 2026-12-17, but show them to me before adding them.
3. Suggest a one-line clarification of the CLAUDE.md rule "When a part is done: tick..." about whether the log records merged work or only finished plan parts. Ask before changing CLAUDE.md.

Done when: every part has one "Done when:" line and no part's scope changed.
```

### Prompt 12: Scope the verification skill to the files it covers

```text
Context: `.claude/skills/verify-conversation-loop/SKILL.md` is a strong skill: a free pass/fail checker for the conversation loop. Its description already names `src/agent.ts`, `src/store.ts` and the retry rules in `src/contract.ts`, but it has no `paths:` field.

Why it matters (Claude Code best practices):
- "Put team procedures in skills": a skill costs only its name and description until used. https://code.claude.com/docs/en/best-practices#put-team-procedures-in-skills
- "Scope rules to one part of the codebase": `paths:` ties guidance to the files it applies to. https://code.claude.com/docs/en/best-practices#scope-rules-to-one-part-of-the-codebase

What to do:
1. Check the skills docs (https://code.claude.com/docs/en/skills) for whether skill frontmatter supports `paths:` and what it does. If it does, add `paths:` for `src/agent.ts`, `src/store.ts`, `src/contract.ts`. If it doesn't, tell me and change nothing.
2. Don't change the description, the body, the commands or the recorded file hashes.

Done when: the frontmatter is valid and `npx tsx test/verify-conversation.ts` still passes.
```

### Prompt 13: Add a deploy skill that only a person can start (later)

```text
Start this only once `docs/plan.md` Phase 2 (Infra) begins.

Context: `docs/deploy.md` describes deploying to Cloud Run `us-east4`, with secrets in Secret Manager and Neon Postgres in AWS `us-east-1`. Deploying has side effects and costs money, so Claude must never start it on its own.

Why it matters (Claude Code best practices):
- "Put team procedures in skills": a multi-step procedure belongs in a skill, and "for a workflow with side effects, like actually cutting that release, add `disable-model-invocation: true`", so Claude can't start it on its own. https://code.claude.com/docs/en/best-practices#put-team-procedures-in-skills
- "Limit access with permission rules and the sandbox": deploy commands like `gcloud run deploy` should also need approval. https://code.claude.com/docs/en/best-practices#limit-access-with-permission-rules-and-the-sandbox

What to do:
1. Create `.claude/skills/deploy/SKILL.md` with `disable-model-invocation: true`, a description that leads with when to use it, and a body that follows `docs/deploy.md` step by step, with the checks `docs/deploy.md` already lists after deploying (`GET /healthz` returns 200, `POST /chat/messages` without auth returns 401, recent logs). Link to `docs/deploy.md` rather than copying it, so there's one source of truth.
2. Add an `ask` permission rule for `gcloud run deploy*` and other deploy commands in `.claude/settings.json`.
3. Don't run any deploy command.

Done when: the skill doesn't appear in what Claude can start on its own, only through `/deploy`, and nothing was deployed.
```

## Conclusion

The repo's main gap is not that it has too little guidance. It has written the right things down, but nothing in the harness acts on them. The rewritten article moves the question from "what should CLAUDE.md say?" to "which rules need the harness to back them up?". Here the answer is about a dozen permission entries, one Stop hook and a 30-second CI job. That is small enough to add in one change, and it would let the already lean `CLAUDE.md` get shorter.

The secrets-file failure also shows something the article's checklist only touches on. A check is only as good as its ability to run where Claude actually works. This repo is developed mostly by parallel Claude cloud sessions on `claude/*` branches. For a repo like that, "works on a fresh checkout" is a precondition for every other best practice, because tests, hooks and reviews all start from a clean clone. Plan Part 1.1 is a production-hardening task, but it is also the most valuable change for Claude Code in this repository, and it is worth doing first.
