# Repo's Claude Code configuration layer vs. the Claude Code best-practices article

Sources: the repo at `/home/user/Health-Tracker-Agent` (HEAD includes commits 313914c…0c9e263), and the article fetched as markdown from https://code.claude.com/docs/en/best-practices (plus the memory, skills, settings-reference, hooks and sub-agents pages on code.claude.com, fetched 2026-12-21).

Inventory (from `ls -laR .claude`, `git ls-files .claude`, `cat .gitignore`):
- `CLAUDE.md` (53 lines, 2,806 bytes), tracked.
- `.claude/settings.json` (5 lines): only `enabledPlugins: {"pstack@cursor-plugins": true}`. Added by commit 808bc3d (repo owner).
- `.claude/rules/pstack-models.md` (13 lines): added by commit 0c9e263 (authored by Claude, "Kept in the repo so cloud sessions keep it").
- `.claude/skills/verify-conversation-loop/SKILL.md` (83 lines): added in commit 140c5f8 with `test/verify-conversation.ts`.
- No `.claude/agents/`, no `.claude/commands/`, no hooks in any settings file, no `.mcp.json`, no `AGENTS.md`, no nested CLAUDE.md files, no `CLAUDE.local.md` in the checkout.
- `.gitignore` line 8: `CLAUDE.local.md`. No `.claude/settings.local.json` entry.
- Non-Claude enforcement that does exist: Husky pre-commit (`.husky/pre-commit`: `npx lint-staged`) running `eslint --fix` + `prettier --write` (`package.json` `lint-staged` block).

## 1. CLAUDE.md: length, content, does every line earn its place?

### Takeaway
At 53 lines the file is well under the 200-line guidance and is mostly the kind of content the article asks for (commands, billed-vs-free distinctions, non-obvious invariants, decisions not in code, a cross-repo pointer). Its weaknesses are: a few lines Claude can infer from code/config, several "never/must" rules that the article says belong in hooks or deny rules rather than prose, no single-test command, and no mention of the exhaustive checker as a verification step.

### Cited Findings
- Article: "Only write down what Claude can't find by reading the repo, or what it would otherwise spend time rediscovering every session" and the two-question test "Could it find this by reading the code? Would it actually go and look? If both are yes, leave it out." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article lists what a CLAUDE.md should hold: "the exact test, typecheck, and lint commands, and how to run a single test file"; "Places where the code is misleading"; "Decisions that aren't in the repo"; "Anything you've had to correct twice already." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Memory docs: "target under 200 lines per CLAUDE.md file. Longer files consume more context and reduce adherence." — [Memory](https://code.claude.com/docs/en/memory)
- Article "What you can stop doing": "Describe your architecture and file layout in CLAUDE.md — Claude reads the repo itself." and "Add IMPORTANT or ALL CAPS … piling on emphasis mostly makes Claude over-apply the rule. If it's a rule that can't bend, turn it into a hook or a deny rule." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "If Claude keeps ignoring a line that is in CLAUDE.md, adding IMPORTANT probably won't fix it … the line is a rule that can't have exceptions, in which case it belongs in a hook." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "If your repo already has one of these [checks], the single most useful line in your CLAUDE.md is the command that runs it." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Memory docs: `@path/to/import` syntax imports files; paths in backticks are not imported. Block-level HTML comments are stripped before injection (use for maintainer notes). — [Memory](https://code.claude.com/docs/en/memory)

Repo evidence, line by line (`CLAUDE.md`):
- L3: one-line stack summary + link to README. Low cost; stack is inferable from `package.json`/`tsconfig.json` but one line is fine.
- L5–13: cross-repo pointer to the iPhone app (https://github.com/gu7araujo/Health-Tracker-App) and "Tool schemas in `src/tools.ts` must match the app". **Strong fit** — information Claude cannot see from this repo. L13 points at `CLAUDE.local.md` for a local checkout path, which matches the article's "personal preferences go in CLAUDE.local.md … add that file to .gitignore" (and `.gitignore:8` does ignore it).
- L17–24: commands block with free/billed annotations ("REAL billed API calls", "free listing; adding --go makes billed calls"). **Strong fit** (exact commands + a gotcha). Missing: how to run a single test file — `npm test` (package.json) chains four files (`tsx test/loop.test.ts && tsx test/edges.test.ts && tsx test/store-postgres.test.ts && tsx test/evals.test.ts`), so `npx tsx test/<file>.ts` is the single-file form the article asks for. Missing: `npx tsx test/verify-conversation.ts` (the exhaustive checker is not part of `npm test`; it is only discoverable via the skill).
- L26: pre-commit hook exists; don't use `--no-verify`. Reasonable; the hook itself is visible in `.husky/`, but the "don't bypass" instruction is a rule that isn't inferable.
- L28: "Never run billed commands … unless asked." This is the archetype of a "can't have exceptions" rule that the article says to move to a deny rule/hook. It is currently prose only (`.claude/settings.json` has no `permissions`).
- L32–35: plan workflow (tick checkboxes, status emoji, dated progress-log row; update decisions.md in the same change) and production stack. **Good fit** — team process/decisions not inferable from code. L35 duplicates README L66 ("Google Cloud Run (`us-east4`) + Secret Manager + Neon Postgres (AWS `us-east-1`)") and docs/decisions.md; it is low-value in CLAUDE.md unless it prevents a recurring mistake.
- L39–43: agent-loop invariants (single API call site, byte-identical `SYSTEM`/`TOOLS` for prompt caching, transcript-is-state, tool_use/tool_result pairing, `WRITE_TOOLS`, `ConversationStore`). **Good fit** — these are "why the code looks like this" decisions a model might "simplify" away. Some overlap with README L19 ("the transcript is the state") and L25–30 layout table.
- L44: "Imports use the `.js` extension (NodeNext)." Inferable from `tsconfig.json` and every existing import, and `tsc` will fail otherwise — candidate to cut per the article's two-question test.
- L45: "Inferred types over annotations. `any` is the enemy" — a style preference differing from defaults; keep (lint enforces `no-explicit-any` per commit 727f654 "remove any", so partly enforced already).
- L46: "Keep it simple: node:http, no framework, minimal dependencies." A decision; keep.
- L50–53: security/privacy rules (never log message content, no secrets, `src/secrets.ts`/`.env*` stay gitignored, owner-scoped queries). Domain-critical and correct to state; however "never log message content" and "secrets stay gitignored" are absolute rules the article would back with a hook/deny rule. Uses `**health data**` bold once — mild emphasis, consistent with the article (no IMPORTANT/ALL CAPS).
- No `@imports` used; README and docs are linked with markdown links (not loaded automatically), which keeps context small — consistent with the article's preference for short files.

### Inferences
- Overall the file is well-aligned; it reads like it was already pruned. Main cuts: L44 (inferable + enforced by tsc), possibly L35 (duplicates README/decisions). Main additions: single-test-file command and the `verify-conversation` checker command, both one-liners in the Commands block.
- L28 ("never run billed commands") and L52 (secrets gitignored) are the best candidates to convert from prose to deterministic config, then shorten the prose.
- Duplication with README is modest (stack, tools list, transcript-is-state); README is not imported, so duplication costs no context except the few repeated lines in CLAUDE.md.
- Using an `@docs/plan.md` import would be counterproductive (138 lines loaded every session); the current plain link is the better choice.

### Gaps
- No session transcripts are available to check whether any CLAUDE.md line is actually being ignored or has had to be "corrected twice", so recommendations to promote rules to hooks are based on rule type, not observed failures.

## 2. .claude/settings.json: permissions, hooks, env

### Takeaway
The committed settings file only enables a third-party plugin (`pstack@cursor-plugins`); it has no permission rules, no hooks and no env. Every hard rule in CLAUDE.md is therefore non-deterministic. The article's recommended moves map directly onto this repo: deny/ask rules for billed commands and secret files, a Stop hook running typecheck+tests, and possibly a PostToolUse formatter.

### Cited Findings
- Article: "For a rule you don't want left to Claude's judgment, use a hook, a deny rule, or a managed setting. CLAUDE.md is for guidelines, and Claude is allowed to decide a guideline doesn't apply." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "`deny` rules hold in every permission mode, including auto and `bypassPermissions`"; example `"deny": ["Read(./.env)", "Read(./.env.local)", "Read(./secrets/**)"]` and `"ask": ["Bash(git push *)"]`. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article caveat: "Rules match tool calls, not intent … The rule doesn't apply to a script that opens the file." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: Stop hook example `{"type":"command","command":"pnpm tsc --noEmit 1>&2 || exit 2"}`; exit 2 blocks the stop and stderr goes back to Claude; after eight consecutive blocks Claude Code ends the turn. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: PostToolUse example running Prettier on `Edit|Write`. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "keep the enforced set small … If you ever find yourself at forty of them, most are probably preferences." and "if you have hooks for things that are only preferences, delete them." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: auto mode (the default for terminal/VS Code sessions) is a classifier that "can be wrong … so your 'never' rules belong in deny rules or hooks." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Settings reference: `enabledPlugins` in project settings turns a plugin on "for everyone in the repository. This doesn't install them, so each user installs them"; `extraKnownMarketplaces` registers a marketplace "so that people who open the repository … get the marketplace without adding it themselves". — [Settings reference](https://code.claude.com/docs/en/settings-reference)
- Settings docs: `.claude/settings.local.json` — Claude Code adds `**/.claude/settings.local.json` to global git excludes when it writes the file; if created by hand, gitignore it yourself. — [Settings](https://code.claude.com/docs/en/settings)
- Settings docs: in Anthropic-hosted multi-repo sessions only `enabledPlugins` and `extraKnownMarketplaces` are read from each repo's `.claude/settings.json`, not permission rules or hooks. — [Settings](https://code.claude.com/docs/en/settings)

Repo evidence:
- `.claude/settings.json` L1–5: `{"enabledPlugins": {"pstack@cursor-plugins": true}}` only. No `extraKnownMarketplaces` entry for `cursor-plugins`, so a collaborator who hasn't added that marketplace gets nothing from this line.
- Billed commands per `package.json`: `dev` (`tsx src/server.ts`), `eval` with `--go`, `eval:judge` with `--go`, `phone`/`phone:proxyman` (drive the dev server). CLAUDE.md L22–23, L28 state the rule in prose only.
- Secrets: `.gitignore` lines 3, 6–7 (`src/secrets.ts`, `.env*`, `!.env.example`); no Read deny rule.
- Verification: `npm run typecheck`, `npm run lint`, `npm test` are free and mocked (CLAUDE.md L18–21) — ideal Stop-hook material. Formatting is already enforced at commit time by Husky/lint-staged (`package.json` lint-staged block).

### Inferences
Concrete suggested `.claude/settings.json` (to be validated by the user; patterns follow the article's `Bash(...)` syntax):
- `permissions.deny`: `Read(./.env)`, `Read(./.env.*)` (keep `.env.example` readable via allow if needed), `Read(./src/secrets.ts)`; `Bash(git commit --no-verify*)` / `Bash(git commit -n*)`.
- `permissions.ask` (not deny, since CLAUDE.md says "unless asked"): `Bash(npm run dev*)`, `Bash(npm run eval* --go*)`, `Bash(npm run eval:judge*)`, `Bash(npm run phone*)`, `Bash(npx tsx src/server.ts*)`, `Bash(npx tsx evals/*)`. `ask` matches the "unless asked" semantics better than `deny`; caveat per the article: patterns match commands, not intent, so `tsx src/server.ts` via another path would slip through. A stronger guard is to not have `ANTHROPIC_API_KEY` in the Claude session's environment at all.
- `permissions.allow`: `Bash(npm test)`, `Bash(npm run typecheck)`, `Bash(npm run lint)`, `Bash(npm run format*)`, `Bash(npx tsx test/*)` — all free and mocked; reduces prompts in manual mode.
- `hooks.Stop`: `npm run typecheck 1>&2 && npm test 1>&2 || exit 2` (CLAUDE.md L21 already says "run after every change"; the article says that's exactly the rule to make deterministic). Tests are documented as fast/free; if `npm test` with PGlite is slow, typecheck-only in the hook and leave tests to CLAUDE.md.
- Optional `PostToolUse` (`Edit|Write`) running `npx prettier --write --ignore-unknown "$f"` and/or `eslint --fix` — lower priority because lint-staged already formats at commit time.
- Optional `PreToolUse` hook on `Edit|Write` to `src/**` that greps the new content for `console.(log|error)` with request/message bodies — would partially back "never log message content" (CLAUDE.md L50). This is heuristic and may be noisy; the article warns enforced rules "occasionally fire when it shouldn't". Note `src/server.ts:51` already has `console.error(err)` and `src/agent.ts:81` logs API error messages — worth a human check that `err` can never carry transcript content.
- Add `extraKnownMarketplaces` for `cursor-plugins` (or drop the `enabledPlugins` line) so the committed setting is meaningful for other contributors.
- Consider adding `.claude/settings.local.json` to `.gitignore` explicitly for collaborators who create it by hand.

### Gaps
- Could not determine what the `pstack@cursor-plugins` marketplace is or its source (no `extraKnownMarketplaces`, no public reference found in the repo); its trust/safety is unassessed.
- Did not measure `npm test` runtime, so whether it is cheap enough for a Stop hook is unverified (CLAUDE.md calls it free; the skill says the separate checker takes ~5 s).

## 3. .claude/rules/: what is there and is it project-relevant?

### Takeaway
The only rule file, `pstack-models.md`, is tool configuration for a third-party plugin (model/effort per pstack role), not a project instruction. Because it has no `paths:` frontmatter it loads into every session for every contributor, which the article and memory docs treat as a context cost. It also contains no content Claude needs for the code itself.

### Cited Findings
- Memory docs: "Rules without `paths` frontmatter are loaded at launch with the same priority as `.claude/CLAUDE.md`." and "Rules load into context every session or when matching files are opened. For task-specific instructions … use skills instead." — [Memory](https://code.claude.com/docs/en/memory)
- Article: use `.claude/rules/` with a `paths:` filter for rules that only matter in one part of the codebase. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: every line loaded at session start "takes a little of Claude's attention on every task, whether it's relevant or not." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Memory docs: personal rules can live in `~/.claude/rules/` and apply to every project on your machine. — [Memory](https://code.claude.com/docs/en/memory)

Repo evidence:
- `.claude/rules/pstack-models.md` L1–13: comment header plus lines like `feature, refactoring: opus medium`, `arena runners: opus high, opus medium, inherit-parent`. Commit 0c9e263 message: "Kept in the repo so cloud sessions keep it."
- It is loaded into this very session's context (it appears as project instructions in the system reminder), confirming always-on loading.
- The rest of the repo has no path-scoped rules; all code rules live in CLAUDE.md L37–46.

### Inferences
- `pstack-models.md` is plugin noise from the project's perspective. Options: (a) keep it, since the stated reason (cloud sessions don't have `~/.claude/rules/`) is legitimate for a single-maintainer repo; (b) move it to `~/.claude/rules/` locally and accept losing it in cloud sessions; (c) keep it but note it is personal tooling. It is small (13 lines), so the cost is minor; the main issue is that it is user-preference config committed into a public repo.
- Candidate path-scoped rules to slim CLAUDE.md: a `src/agent.ts`/`src/store*.ts` rule carrying the loop invariants (CLAUDE.md L39–43) with `paths: ["src/agent.ts","src/store*.ts","src/contract.ts"]`; and a `src/tools.ts` rule carrying "schemas must match the app" + `WRITE_TOOLS`. Caveat from memory docs: path-scoped rules load only on Read/Write/Edit of matching files (not `sed -i`). Given CLAUDE.md is only 53 lines, this split is optional, not necessary.

### Gaps
- Whether the pstack plugin actually reads this file (vs. a user-level copy) could not be verified.

## 4. .claude/skills/: verify-conversation-loop quality

### Takeaway
`verify-conversation-loop` is a high-quality, project-specific skill that fits the article's guidance closely: it encodes team knowledge Claude cannot infer (what the checker proves, the bugs it found and why fixes must stay, how to interpret CHANGED/KNOWN), gives a free pass/fail check, and has a description that front-loads the trigger (files and symptoms). Main risks are staleness (hard-coded commit and file hashes) and length relative to what's needed at invocation.

### Cited Findings
- Article: skills hold "a procedure or a piece of team knowledge"; "For a skill Claude can start on its own, it sees the name and description in every session, but only reads the full file when the task calls for it." and "The CLAUDE.md rule applies to skills too: only write down what Claude can't find on its own." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "For a workflow with side effects … add `disable-model-invocation: true`." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Skills docs: `description` is "What the skill does and when to use it … Put the key use case first"; combined description + `when_to_use` capped at 1,536 characters; optional `paths` frontmatter activates a skill for matching files; optional `allowed-tools`. — [Skills](https://code.claude.com/docs/en/skills)
- Article: "Give Claude something it can run that comes back pass or fail." — [Best practices](https://code.claude.com/docs/en/best-practices)

Repo evidence (`.claude/skills/verify-conversation-loop/SKILL.md`):
- L2–3 frontmatter: `name` + a ~330-character description naming the properties checked, the files (`src/agent.ts`, `src/store.ts`, retry rules in `src/contract.ts`) and symptoms (409, duplicated message, stuck conversation, lost tool outcome). Well under the 1,536-char cap; trigger-first.
- L8–13: two commands, both free (API mocked, secrets stubbed) — read-only side effects, so leaving model invocation enabled is correct (no `disable-model-invocation` needed).
- L19–22 coverage table; L39–46 properties with "harm when it breaks"; L50–56 "Do not simplify the fixes away" — exactly the "places where the code is misleading / decisions not in repo" category.
- L24–31: "Last confirmed against commit 808bc3de… plus the five fixes", with `git hash-object` values. Verified today: `git hash-object src/agent.ts src/store.ts src/contract.ts` returns `eb108294…`, `4bee0507…`, `e6570169…`, matching L28–30, so the skill is current at HEAD.
- L60–72: result interpretation and post-change procedure ("Never loosen a property to make it pass").
- L74–83: explicit scope and what's not covered (PostgresStore leases, server.ts, streaming…).
- The checker `test/verify-conversation.ts` is not in `npm test` (package.json `test` script), and CLAUDE.md doesn't mention it; discovery depends on the skill description matching.

### Inferences
- Worth keeping as-is; it is a model example of the article's "team knowledge in a skill" advice.
- Suggested tweaks: add `paths: ["src/agent.ts","src/store.ts","src/contract.ts"]` so it surfaces when those files are touched (skills docs support this); optionally add `allowed-tools` limited to Bash/Read for the check. Consider adding the checker to a Stop hook or CI only when those files changed, since the skill says to run it "before and after any change" — currently that's a non-deterministic instruction.
- The hash block is a useful staleness detector but needs manual maintenance (L72); that's acknowledged in the skill itself.
- 83 lines is acceptable because it only loads on invocation.

### Gaps
- Did not run the checker (read-only assignment, though it is free); pass status at HEAD is taken from the skill's own claim (L37 "All pass today") plus the matching hashes.

## 5. Subagents, slash commands, MCP; what's missing

### Takeaway
There are no custom subagents, no commands, no `.mcp.json`. For a public repo handling health data, the article's read-only reviewer pattern (`tools: Read, Grep, Glob`) is the most relevant addition — e.g. a privacy/security reviewer checking for logged message content, unscoped `owner` queries, secrets, and `WRITE_TOOLS` drift. MCP is not needed: the article prefers CLIs (`gh`) where they exist, and the cross-repo need is covered by CLAUDE.md's link.

### Cited Findings
- Article: custom subagents in `.claude/agents/` with `tools: Read, Grep, Glob` give "a reviewer that can't edit anything, and that limit is enforced by Claude Code rather than requested in a prompt"; example `reviewer.md` reviewing against a spec, "report only the gaps that affect correctness. Skip style." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: subagents pay off for "Getting a reviewer that hasn't seen how the code was written" and cost tokens; set `model: haiku` for simple work. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: "If that system has a CLI, that's usually the easiest way in. With `gh` installed … For systems without a CLI, there's MCP." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: built-in `/code-review` reviews the diff in a fresh subagent. — [Best practices](https://code.claude.com/docs/en/best-practices)
- Subagent frontmatter supports `description`, `tools`, `disallowedTools`, `model`, `permissionMode`, `hooks`, `maxTurns`, `effort`, etc. — [Subagents](https://code.claude.com/docs/en/sub-agents)
- Article: side-effecting workflows (e.g. release/deploy) belong in skills with `disable-model-invocation: true`. — [Best practices](https://code.claude.com/docs/en/best-practices)

Repo evidence:
- No `.claude/agents/`, `.claude/commands/`, `.mcp.json` (directory listing).
- Privacy rules exist only as prose: CLAUDE.md L50–53.
- `docs/deploy.md` (129 lines) is a deploy checklist; `docs/plan.md` tracks rollout with a strict update procedure (CLAUDE.md L32–34).
- Front-end lives in a separate public GitHub repo (CLAUDE.md L7).

### Inferences
- Add `.claude/agents/privacy-reviewer.md` (tools: Read, Grep, Glob) whose prompt checks the diff against CLAUDE.md L50–53 and L39–43: no message content in logs, every query owner-scoped, no secrets, write tools in `WRITE_TOOLS`, tool schemas vs. the app repo. Skip style. This is the article's reviewer pattern applied to the repo's highest-risk invariants. Alternatively rely on built-in `/security-review` + `/code-review`, which may be enough for a solo maintainer.
- A `deploy` skill with `disable-model-invocation: true` wrapping `docs/deploy.md` is a natural fit once Part-of-plan deployment work starts (deploys are side-effecting and billed).
- A small `update-plan` skill could encode the plan-ticking procedure (CLAUDE.md L32–34) and move it out of always-on context — optional; it's only 3 lines today.
- MCP: not needed; `gh` covers GitHub/front-end repo reads.

### Gaps
- No evidence of how often reviews are done or which failures recur, so the value of a custom reviewer vs. built-in `/security-review` is a judgment call.

## 6. CLAUDE.local.md conventions

### Takeaway
Correctly handled: `CLAUDE.local.md` is gitignored (`.gitignore:8`, confirmed by `git check-ignore -v CLAUDE.local.md` → `.gitignore:8`) and CLAUDE.md L13 uses it for a machine-specific fact (local checkout path of the app repo), which is exactly the article's intended use. One caveat: it only exists in the worktree where it was created.

### Cited Findings
- Article: "Your personal preferences go in CLAUDE.local.md instead of CLAUDE.md, and you add that file to .gitignore so it stays out of the repo." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Memory docs: CLAUDE.local.md example uses "Your sandbox URLs, preferred test data"; "a gitignored CLAUDE.local.md only exists in the worktree where you created it. To share personal instructions across worktrees, import a file from your home directory instead." — [Memory](https://code.claude.com/docs/en/memory)
- Memory docs: a CLAUDE.local.md stops Claude from reading AGENTS.md by default (not applicable — repo has no AGENTS.md). — [Memory](https://code.claude.com/docs/en/memory)

Repo evidence: `.gitignore:8` `CLAUDE.local.md`; CLAUDE.md L13 "A local checkout may be listed in `CLAUDE.local.md`." No CLAUDE.local.md present in this (cloud) checkout.

### Inferences
- Keep. If the maintainer uses worktrees (`claude -w`), consider `@~/.claude/health-tracker-local.md` import in CLAUDE.local.md or a `.worktreeinclude` entry, per the docs.
- `CLAUDE.md` L13 references `CLAUDE.local.md` in backticks, so it won't be treated as an `@import` — correct.

### Gaps
- Cannot see the user's actual CLAUDE.local.md contents (not in repo).

## Summary assessment (for the report writer)

### Takeaway
Worth keeping: the short, targeted CLAUDE.md (cross-repo pointer, billed/free command annotations, loop invariants, privacy rules, plan workflow); the `verify-conversation-loop` skill; the gitignored CLAUDE.local.md convention; Husky/lint-staged. Main gaps vs. the article: zero deterministic enforcement in Claude Code config (no permissions, no hooks) for rules phrased as "never/must"; a third-party plugin rule always loaded into context; no read-only reviewer subagent for health-data invariants; missing single-test and checker commands in CLAUDE.md.

### Cited Findings
- Article's central framing: non-deterministic (CLAUDE.md, skills) vs. deterministic (hooks, deny rules, managed settings), and "If you keep adding emphasis to a CLAUDE.md line and Claude still misses it, that's a sign the line belongs in a hook. The reverse holds too." — [Best practices](https://code.claude.com/docs/en/best-practices)
- Article: `/doctor` and `/doctor prompt-audit` suggest cuts and flag stale/contradicting instructions across CLAUDE.md, rules, skills. — [Best practices](https://code.claude.com/docs/en/best-practices); [Memory](https://code.claude.com/docs/en/memory)

### Inferences
Priority list of changes:
1. `.claude/settings.json`: add `permissions` (ask for billed commands, deny reading `.env*`/`src/secrets.ts`, deny `--no-verify`, allow free checks) and a `Stop` hook running typecheck (+ tests if fast).
2. CLAUDE.md: add single-test-file command and `npx tsx test/verify-conversation.ts`; drop L44 (NodeNext `.js` imports, enforced by tsc); consider dropping L35 (stack, duplicated in README/decisions).
3. `.claude/agents/privacy-reviewer.md` (read-only) for health-data invariants.
4. Decide on `pstack-models.md` (keep as documented personal tooling vs. move to user scope) and add `extraKnownMarketplaces` or remove the `enabledPlugins` entry.
5. Add `paths:` to the verify-conversation-loop skill.
6. Run `/doctor prompt-audit` periodically.

### Gaps
- Article advice is current as of the fetch date (2026-12-21); docs change frequently.
