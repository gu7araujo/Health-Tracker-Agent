# Claude Code best practices (code.claude.com/docs/en/best-practices), digested as a repo checklist

Sources fetched 2026-12-21:
- BP = [Best practices for Claude Code](https://code.claude.com/docs/en/best-practices) (full text retrieved, primary)
- MEM = [How Claude remembers your project](https://code.claude.com/docs/en/memory) (CLAUDE.md, rules, imports)
- SK = [Extend Claude with skills](https://code.claude.com/docs/en/skills) (frontmatter, invocation control)

## Q1. What does the article recommend, section by section?

### Takeaway
The current article is organised around four failure modes: (1) Claude lacks information it can't see in the repo, (2) it has no check to run, (3) a rule that can't have exceptions was left to the model, (4) a default costs too much. It then covers steering a session, unattended runs, and a "What you can stop doing" table. Its core idea is the split between **non-deterministic** instructions (prompt, CLAUDE.md, skills: Claude decides) and **deterministic** ones (hooks, deny rules, managed settings, tests and CI: the harness enforces them).

### Cited Findings

**Intro / framing**
- In most cases a plain first prompt in a fresh session already does the right thing. New terminal and VS Code sessions start in auto mode, Claude can delegate to subagents, and conversations compact automatically. Setup pays off only for project knowledge or constraints that Claude can't see: "A deploy process that lives in someone's head", "A file that must never be read", "A check that has to pass before anything counts as done", "A budget you need to stay under" — [BP](https://code.claude.com/docs/en/best-practices)
- Four failure modes: (a) Claude built something different, or has to rediscover the same fact every session → missing information; (b) it said done but wasn't → no way to check its work; (c) it did something forbidden or skipped a mandatory step → "A prompt alone can't guarantee either"; (d) right answer but too much time, tokens or prompts → change a default — [BP](https://code.claude.com/docs/en/best-practices)
- Team-wide setup lives on a separate page, [admin-setup](https://code.claude.com/docs/en/admin-setup.md) — [BP](https://code.claude.com/docs/en/best-practices)

**Deterministic vs non-deterministic instructions**
- Table, non-deterministic vs deterministic: *What to do*: prompt, CLAUDE.md, skills Claude picks up itself vs hooks and skills only you can start. *What it can touch*: auto mode's classifier vs deny rules, strict-mode sandbox, managed settings. *When it's done*: request for evidence, `/goal`, `/code-review` vs tests, typecheck, a `Stop` hook, CI. *How much it spends*: effort, Claude's pace vs `--max-turns` / `--max-budget-usd` with `-p`, a spend limit. *Who has the last word*: Claude's summary vs branch protection, a person approving the merge — [BP](https://code.claude.com/docs/en/best-practices)
- "Most of the time, you want Claude to decide." The deterministic kind is for rules you don't want left to judgment, usually project-specific, e.g. "Never edit the generated client in `src/gen/`" and "Always run the license-header script after creating a file" — [BP](https://code.claude.com/docs/en/best-practices)
- Tip: "If you keep adding emphasis to a CLAUDE.md line and Claude still misses it, that's a sign the line belongs in a hook. The reverse holds too: if you have hooks for things that are only preferences, delete them and let Claude decide." — [BP](https://code.claude.com/docs/en/best-practices)

**Tell Claude what it can't see**
- "Only write down what Claude can't find by reading the repo, or what it would otherwise spend time rediscovering every session." Test: (1) Could it find this by reading the code? (2) Would it actually go and look? "If both are yes, leave it out." — [BP](https://code.claude.com/docs/en/best-practices)
- Things Claude can't find: meeting decisions, a deploy process in one person's head, the env var integration tests need. There is also information that *is* in the repo but takes minutes of digging every session — [BP](https://code.claude.com/docs/en/best-practices)
- *Write a specific prompt*: name the file, describe the symptom, say what "fixed" looks like, and state your preference between reasonable approaches. Example: "users report login fails after the session times out. look at token refresh in src/auth/, write a failing test that reproduces it, then fix it." Hand things over directly: `@path` for files, pasted screenshots, piped output (`cat error.log | claude -p ...`) — [BP](https://code.claude.com/docs/en/best-practices)
- "think step by step" and "be thorough" are ordinary prompt text, not keywords. Effort level is the real control. "be ambitious" still helps for scope. Vague prompts are fine for exploration — [BP](https://code.claude.com/docs/en/best-practices)
- *Brainstorm first*: ask Claude to "Interview me until you could write the spec, then write it to SPEC.md". Then start a fresh session to build from SPEC.md, which also becomes the reviewer's reference — [BP](https://code.claude.com/docs/en/best-practices)
- *Keep CLAUDE.md short*: it loads every session, so "every line in it takes a little of Claude's attention on every task". It should hold: (1) how to confirm work, meaning the exact test, typecheck and lint commands and how to run a single test file; (2) places where the code is misleading, e.g. an old pattern new code must not copy, or a dir that looks unused but isn't; (3) decisions not in the repo, e.g. error helper, deploys, what needs migration review; (4) "Anything you've had to correct twice already". The sample has `# Commands`, `# Conventions` and `# Gotchas` sections — [BP](https://code.claude.com/docs/en/best-practices)
- Confirm loading with `/context all` (Memory files list). Keep the typecheck line to the bare command and enforce it with a Stop hook. `/init` generates a start ("the work is mostly removing lines"). Stay under 200 lines. `/doctor` suggests cuts. `/doctor prompt-audit` flags instructions written for older models, references to missing files, and contradictions — [BP](https://code.claude.com/docs/en/best-practices)
- Personal preferences go in `CLAUDE.local.md`, which is added to `.gitignore`. An existing `AGENTS.md` is read only until a CLAUDE.md or CLAUDE.local.md exists. Import it to keep both — [BP](https://code.claude.com/docs/en/best-practices)
- If Claude keeps ignoring a line, "adding IMPORTANT probably won't fix it". Either the file is too long or the rule belongs in a hook — [BP](https://code.claude.com/docs/en/best-practices)
- *Scope rules*: rules that matter in one part of the codebase go in `.claude/rules/` with a `paths:` frontmatter filter (example: `src/api/**/*.ts`) — [BP](https://code.claude.com/docs/en/best-practices)
- *Team procedures in skills* (`.claude/skills/<name>/SKILL.md`): release steps, incident runbooks, doc style. They are lighter than CLAUDE.md because only name and description sit in context until the skill is used. "only write down what Claude can't find on its own" also applies to skills. Workflows with side effects get `disable-model-invocation: true` so only the user can start them (`/release` example) — [BP](https://code.claude.com/docs/en/best-practices)
- *Connect tools*: prefer a CLI (e.g. `gh`, or point Claude at `--help`). Use MCP (`claude mcp add ...`) for systems without one, and turn off MCP servers you don't need in `/mcp` because each adds tool names and instructions to context. For typed languages, a code intelligence plugin enables jump-to-definition — [BP](https://code.claude.com/docs/en/best-practices)

**Give Claude a check to run**
- "Give Claude something it can run that comes back pass or fail." Examples: a test file, a build exit code, a linter, a fixture-diff script, a browser screenshot next to the mockup. "If your repo already has one of these, the single most useful line in your CLAUDE.md is the command that runs it." — [BP](https://code.claude.com/docs/en/best-practices)
- The strictness ladder: in the prompt ("keep going until they pass") → `/goal <condition>`, checked by a separate model each turn, mostly useful for long background runs → `Stop` hook (harness-enforced; exit 2 sends Claude back) → `/code-review` by a fresh subagent — [BP](https://code.claude.com/docs/en/best-practices)
- Ask for *evidence*: the command run and its output, or a screenshot. "'All tests pass' on its own tells you very little." `/verify` builds and runs the app and catches what tests miss — [BP](https://code.claude.com/docs/en/best-practices)
- *Review against spec*: a subagent reviews the diff against SPEC.md and reports correctness gaps with "skip style". Anti-pattern: "A reviewer that's asked to find problems will always find something. If you fix every finding, you end up with extra abstraction layers and tests for cases that can't happen." — [BP](https://code.claude.com/docs/en/best-practices)
- *Stop hook example* in `.claude/settings.json`: `{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"pnpm tsc --noEmit 1>&2 || exit 2"}]}]}}`. stderr is returned to Claude. After 8 consecutive blocked stops with no tool call in between, Claude Code ends the turn anyway (raise the cap with `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP`) — [BP](https://code.claude.com/docs/en/best-practices)

**Enforce the rules that can't have exceptions**
- "CLAUDE.md is for guidelines, and Claude is allowed to decide a guideline doesn't apply." Examples to move out of CLAUDE.md into config: `Never read .env`, `Always run the formatter after editing`, `Don't touch the migrations folder` — [BP](https://code.claude.com/docs/en/best-practices)
- Hooks can be a shell command, an HTTP POST, an MCP tool call, or a `prompt`/`agent` hook. The prompt/agent kinds ask a model, so they are not deterministic. To enforce a rule, use `command`, `http` or `mcp_tool`. On `PreToolUse`, add `onFailure: "block"` so a crash or timeout also blocks the action (e.g. a secret scanner) — [BP](https://code.claude.com/docs/en/best-practices)
- Formatter example: a `PostToolUse` hook with matcher `Edit|Write` running `npx prettier --write --ignore-unknown "$f"` on `.tool_input.file_path`. Edits made through Bash (e.g. `sed -i`) need a working-tree scan hook. Protected folders: a `PreToolUse` hook that exits 2, plus an `Edit(./migrations/**)` deny rule. "a hook is for a rule with zero exceptions"; "Prefer named exports" stays in CLAUDE.md — [BP](https://code.claude.com/docs/en/best-practices)
- Permissions: `deny` holds in every mode, including auto and `bypassPermissions`. Example: `allow: ["Bash(pnpm tsc --noEmit)"]`, `ask: ["Bash(git push *)"]`, `deny: ["Read(./.env)","Read(./.env.local)","Read(./secrets/**)"]`. Limits: Read rules also cover some Bash reads such as `cat .env`, but not a script that opens the file. A WebFetch deny doesn't stop `curl` unless the sandbox is on — [BP](https://code.claude.com/docs/en/best-practices)
- Sandbox: `/sandbox` sets OS-level FS and network limits (macOS, Linux, WSL2) and picks up Read deny and WebFetch domain rules. Strict mode turns off the retry outside the sandbox. Warning: auto mode is a classifier that can be wrong, so "your 'never' rules belong in deny rules or hooks" — [BP](https://code.claude.com/docs/en/best-practices)
- Scope: `.claude/settings.local.json` and `~/.claude/settings.json` are personal. `.claude/settings.json` is committed and team-wide: deny applies immediately, but allow and hooks wait for workspace trust. Managed settings belong to the org. "keep the enforced set small … If you ever find yourself at forty of them, most are probably preferences" — [BP](https://code.claude.com/docs/en/best-practices)

**Change a default**
- Leave defaults alone until a task costs too much, then check `/usage`. Current defaults: auto mode, Opus 5.5 at medium effort, Claude decides on subagents, auto-compaction — [BP](https://code.claude.com/docs/en/best-practices)
- Permission modes: in Manual mode "after the tenth prompt you start approving without reading". `bypassPermissions` only makes sense in a disposable container. Auto mode blocks `curl | bash`, prod deploys and migrations, force pushes, exfiltration, and content-driven actions. After 3 blocks in a row (or 20 total) it falls back to asking. Saying "don't push until I've reviewed" works, but it can be lost at compaction, so use a deny rule for anything that matters. Tune with `autoMode.allow` / `environment` in **`~/.claude/settings.json` only** (project `autoMode` is ignored), always keeping `"$defaults"`. Use `/fewer-permission-prompts` to build an allowlist in `.claude/settings.json` — [BP](https://code.claude.com/docs/en/best-practices)
- Effort: medium by default. Go high or xhigh for subtle bugs, flaky tests and schema changes; low for fast iteration; `max` only for hard unattended problems because it overthinks ordinary tasks. `ultrathink` gives one-off deep reasoning. Sonnet is cheaper for routine work, Haiku fits simple subagents — [BP](https://code.claude.com/docs/en/best-practices)
- Subagents pay off for parallel work, keeping long output out of context, an unbiased reviewer, and restricted tools. They cost tokens and sometimes time. "by default it's the same model … not a smarter answer." To save: `model: haiku` for simple jobs, short summaries back, and a custom agent in `.claude/agents/` limited to `tools: Read, Grep, Glob` (sample `reviewer.md`: "report only the gaps that affect correctness. Skip style.") — [BP](https://code.claude.com/docs/en/best-practices)
- Cost and context: there is a 1M window plus auto-compaction, but every turn still re-sends the conversation. Run `/clear` between unrelated tasks (`/clear <name>` to find it in `/resume`) and `/compact <focus>`. Watch background `/loop`s, goal checks and subagents. Prompt cache lasts ~1h on a subscription and 5 min on API, cloud or credits (subagents get 5 min) — [BP](https://code.claude.com/docs/en/best-practices)

**Steer the session**
- "Watch the first minute, press Esc the moment Claude drifts, and after two failed corrections run /clear and write a better prompt instead of a third." `/rewind` (or Esc twice) rolls back code and/or conversation; checkpoints don't cover Bash-made changes, so keep using git. `/btw` asks a side question without adding to history. `/rename` + `claude --resume <name>` and `claude --continue` resume work — [BP](https://code.claude.com/docs/en/best-practices)

**Let Claude run without you**
- Five questions before an unattended run: (1) does it know what done looks like (goal, spec, failing test)? (2) can it check its work (tests, Stop hook, review)? (3) what may it touch (permission rules, `dontAsk`, sandbox, worktree, one pushable branch)? (4) what stops it (`--max-turns`, `--max-budget-usd`, spend limit)? (5) where does the result go and who signs off (PR plus human approval)? — [BP](https://code.claude.com/docs/en/best-practices)
- Headless: `claude -p`. Use `--bare` to skip repo and home hooks, skills, MCP and CLAUDE.md; it needs an API key, and hooks passed via `--settings` don't run under `--bare`. Also `--append-system-prompt`, `--mcp-config`, `--settings`, `--allowedTools`, `--permission-mode dontAsk`, `--output-format json|stream-json --verbose`. Fan-out loop example with `--max-turns 20` and an "OK/FAIL" reply. "Try it on three files first." `--permission-mode auto` with `-p` denies the blocked action and continues — [BP](https://code.claude.com/docs/en/best-practices)
- Scheduling: `/loop 15m …` inside a session (don't leave it running in a long conversation). `/schedule` sets up cloud scheduled tasks (needs a claude.ai login) with GitHub or API triggers. Protect `main` with a branch rule the task can't bypass, and watch the first few runs — [BP](https://code.claude.com/docs/en/best-practices)
- Parallel sessions: `claude -w <name>` starts a session in a worktree. A worktree lacks gitignored files and deps, so list small needed files in `.worktreeinclude` and keep the install command in CLAUDE.md. Clean up `claude -p --worktree` runs manually. Use `/batch` for large mechanical changes (5–30 units, one PR each) and `claude agents` (research preview). A second session works as an independent reviewer — [BP](https://code.claude.com/docs/en/best-practices)

**What you can stop doing (obsolete advice)**
- Managing context aggressively. Still `/clear` between tasks — [BP](https://code.claude.com/docs/en/best-practices)
- IMPORTANT/ALL CAPS: "piling on emphasis mostly makes Claude over-apply the rule". Use a hook or deny rule, or shorten the file — [BP](https://code.claude.com/docs/en/best-practices)
- Subagents to protect context, or to get a better answer. A fresh *reviewer* is the different thing that does help — [BP](https://code.claude.com/docs/en/best-practices)
- "think hard" phrasing → use effort or `ultrathink` — [BP](https://code.claude.com/docs/en/best-practices)
- "keep going / don't be lazy" → give a check, `/goal`, or a Stop hook — [BP](https://code.claude.com/docs/en/best-practices)
- "Describe your architecture and file layout in CLAUDE.md" → "Claude reads the repo itself. Only write down what isn't in there." — [BP](https://code.claude.com/docs/en/best-practices)

### Inferences
- The article has been substantially rewritten relative to older versions. It no longer contains an "explore → plan → code → commit" workflow or a plan-mode section (a search of the fetched text finds no "plan mode"). Planning is now covered by "interview me → SPEC.md → fresh session" and by review against the spec. A checklist should not expect plan-mode artifacts.
- It is version-specific: it references Opus 5.5 / Fable 5.2 defaults, auto mode as the default, `/goal`, `/doctor prompt-audit` (v2.1.283+), `claude agents` (research preview), and a 1M context window.

### Gaps
- Not separately fetched: the hooks reference, the sub-agents page, the permissions page and the headless page. Details above come only from how BP summarises them.

## Q2. CLAUDE.md specifics (from the memory page)

### Takeaway
Keep CLAUDE.md under 200 lines, concrete and verifiable, consistent, and limited to facts every session needs. Move procedures to skills and area-specific rules to path-scoped `.claude/rules/`. Imports organise content but don't reduce context.

### Cited Findings
- Add to CLAUDE.md when Claude repeats a mistake, a code review catches something it should have known, you retype a correction, or a new teammate would need the context. Move "multi-step procedure or only matters for one part of the codebase" content to a skill or path-scoped rule — [MEM](https://code.claude.com/docs/en/memory)
- Write instructions "concrete enough to verify", e.g. "Run `npm test` before committing" rather than "Test your changes". Size: "target under 200 lines per CLAUDE.md file". Structure: headers and bullets. Consistency: contradictions are resolved arbitrarily, so review periodically or run `/doctor prompt-audit` — [MEM](https://code.claude.com/docs/en/memory)
- `@path` imports: relative to the importing file, max depth 4, paths in backticks are not imported. External imports (outside the repo) trigger an approval dialog. Imports "don't reduce its context cost" — [MEM](https://code.claude.com/docs/en/memory)
- `CLAUDE.local.md` is for private per-project preferences, gitignored, and only exists in the worktree where it was created. Use `@~/.claude/...` to share across worktrees — [MEM](https://code.claude.com/docs/en/memory)
- Block-level HTML comments in CLAUDE.md are stripped before injection, so they can hold maintainer notes at no token cost — [MEM](https://code.claude.com/docs/en/memory)
- `.claude/rules/`: one topic per file with a descriptive name. Rules without `paths` load at launch like CLAUDE.md. `paths` is the only frontmatter field read; other fields are silently ignored, and bad YAML makes a rule load as unscoped. Path rules load on Read/Write/Edit of matching files, not on `sed -i` changes — [MEM](https://code.claude.com/docs/en/memory)
- `/doctor` trims content Claude can derive (directory layouts, dependency lists, architecture overviews) and keeps pitfalls, rationale and non-default conventions. `/status` warns above ~40,000 chars per file at 200K context — [MEM](https://code.claude.com/docs/en/memory)
- If CLAUDE.md sets commit or PR rules, turn off the built-in ones with `includeGitInstructions` or `attribution` to avoid competing guidance. Anything that must run at a fixed point (before commit, after edit) should be a hook — [MEM](https://code.claude.com/docs/en/memory)
- The project-root CLAUDE.md survives `/compact` (it is re-read). Instructions given only in conversation don't — [MEM](https://code.claude.com/docs/en/memory)

### Inferences
- Under MEM's frontmatter rule, a `.claude/rules/*.md` file whose frontmatter isn't `paths` (or that has `#` comment lines instead of frontmatter) loads unconditionally every session.

### Gaps
- None material.

## Q3. Skills specifics

### Takeaway
Skills hold procedures, with a concise body and an accurate description. Use `disable-model-invocation: true` for side-effecting workflows. SKILL.md stays under 500 lines, with detail in supporting files.

### Cited Findings
- Frontmatter: only `description` is recommended. Put the key use case first; `description` plus `when_to_use` is truncated at 1,536 chars. Other fields: `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context: fork`, `agent`, `hooks`, `paths` — [SK](https://code.claude.com/docs/en/skills)
- "Keep the body itself concise. Once a skill loads, its content stays in context across turns … State what to do rather than narrating how or why." "Keep SKILL.md under 500 lines." Reference supporting files from SKILL.md — [SK](https://code.claude.com/docs/en/skills)
- `disable-model-invocation: true` is for side effects or timing control (`/deploy`, `/commit`). `user-invocable: false` is for background knowledge — [SK](https://code.claude.com/docs/en/skills)
- A project skill named `verify` or `simplify` (model-invocable) makes Claude Code tell Claude to run it before each commit, except for docs or test changes. `/run-skill-generator` records a run recipe at `.claude/skills/run-<name>/` — [SK](https://code.claude.com/docs/en/skills)

### Inferences
- A repo skill that wraps a verification procedure counts as "give Claude a check", but it is still non-deterministic.

### Gaps
- The skills page was truncated near "Evaluate and iterate on a skill" (last ~9.7K chars unread).

## Q4. Numbered checklist for auditing a repository

### Takeaway
Each item below can be checked by inspecting repo files (CLAUDE.md, CLAUDE.local.md, .gitignore, .claude/settings.json, .claude/rules, .claude/skills, .claude/agents, .worktreeinclude, CI) or by looking at workflow evidence. [D] marks deterministic enforcement and [N] marks guidance.

### Cited Findings (checklist; all items derive from [BP](https://code.claude.com/docs/en/best-practices) unless marked MEM/SK)

**A. CLAUDE.md content and size**
1. [N] A CLAUDE.md exists, is under 200 lines (MEM), and is under ~40K chars.
2. Each line passes the test "Claude couldn't find it by reading the code, or wouldn't go look". No architecture or file-layout descriptions, dependency lists or directory trees (BP "stop doing" table; MEM /doctor).
3. It lists the exact test, typecheck and lint commands **and how to run a single test file**.
4. It names misleading code: legacy patterns not to copy, dirs that look dead but aren't.
5. It records decisions not in the repo: deploy process, chosen helpers, review requirements, required env vars ("Gotchas").
6. No IMPORTANT, ALL CAPS or piled-on emphasis. Rules that can't bend have moved to hooks or deny rules.
7. Instructions are concrete and verifiable, grouped under headers and bullets, with no contradictions or stale file references (MEM; `/doctor prompt-audit`).
8. Install or dependency setup commands are present (needed for fresh worktrees).
9. Personal or machine-specific items are in `CLAUDE.local.md`, and that file is in `.gitignore` (MEM).
10. `@imports` are used deliberately. Paths meant only as mentions are in backticks. Imports are not used as a way to shrink context (MEM).
11. If CLAUDE.md sets commit or PR rules, check for conflicts with built-in git instructions or attribution (MEM).
12. Multi-step procedures (release, deploy, runbooks, plan-update rituals) live in skills, not CLAUDE.md.
13. Area-specific rules live in `.claude/rules/*.md` with valid `paths:` frontmatter. Rules without `paths` are understood to load always (MEM).

**B. Verification ("give Claude a check")**
14. [D] A pass/fail check exists (tests, typecheck, lint, build, fixture diff, screenshot) and its command is in CLAUDE.md.
15. [D] Optional: a `Stop` hook in `.claude/settings.json` runs the fast check (`… 1>&2 || exit 2`).
16. [D] CI runs the same checks. Branch protection or human merge approval is the "last word".
17. [N] Workflow asks for evidence (command + output), uses `/code-review` or a fresh reviewer subagent against a spec with "skip style", and optionally `/verify` or a `verify` skill (SK).
18. [N] For fuzzy features, a spec file exists (SPEC.md / interview pattern) to serve as the definition of done and the review reference.

**C. Enforcement of no-exception rules**
19. [D] Secrets: `permissions.deny` covers `Read(./.env*)` and secret files (e.g. `Read(./secrets/**)`), not just CLAUDE.md prose.
20. [D] "Always do X after edit" rules (format, license headers) are `PostToolUse` command hooks, or are otherwise deterministic (e.g. a git pre-commit hook; note BP's example is a Claude hook).
21. [D] "Never touch path X" rules are a `PreToolUse` exit-2 hook and/or an `Edit(./path/**)` deny rule.
22. [D] Enforcing hooks use `command`/`http`/`mcp_tool`, not `prompt`/`agent`. Critical PreToolUse hooks set `onFailure: "block"`.
23. The enforced set is small. Hooks don't encode mere preferences.
24. Scope is correct: team rules in committed `.claude/settings.json`, personal ones in `.claude/settings.local.json` (gitignored), and `autoMode` config only in `~/.claude/settings.json` with `"$defaults"` kept.
25. [D] Optional: the sandbox is enabled (strict mode for hard limits). A WebFetch deny alone does not block `curl`.

**D. Skills, subagents, tools**
26. Skills are in `.claude/skills/<name>/SKILL.md` with an accurate, use-case-first description, a concise body under 500 lines, and supporting files referenced (SK).
27. Side-effecting skills (release, deploy, billed operations) set `disable-model-invocation: true`.
28. Skills contain only what Claude can't find itself.
29. Custom subagents in `.claude/agents/` have restricted `tools` (e.g. a reviewer with `Read, Grep, Glob`), `model: haiku` for simple jobs, and ask for short summaries back.
30. Subagents are used for parallelism, noisy output or independent review, not "for a better answer" or for context protection.
31. External systems are reached via CLI (`gh`) where possible, and MCP otherwise. Unused MCP servers are disabled. A code-intelligence plugin is considered for typed languages.

**E. Cost and defaults**
32. No obsolete prompt rituals ("think hard", "keep going", "don't be lazy") in CLAUDE.md, skills or rules. Effort and model choices are deliberate (e.g. `effort` in skill frontmatter or per-role model config).
33. `/clear` between unrelated tasks. `/usage` checked when costs feel high. Background loops are bounded.

**F. Unattended / parallel work**
34. Headless or CI runs use `-p` with `--allowedTools`, `--permission-mode dontAsk`, `--max-turns` / `--max-budget-usd`, and structured output, and are piloted on a few items first.
35. Cloud scheduled tasks or routines: `main` is protected by a branch rule the task can't bypass.
36. Parallel work uses worktrees (`claude -w`). `.worktreeinclude` lists small gitignored files needed (e.g. `.env`). CLAUDE.md holds the install command.
37. Steering habits: Esc early, `/rewind` (git still needed for Bash-made changes), `/clear` after two failed corrections.

### Inferences
- Items 1–13, 19–29, 35–36 can be checked statically in a repo. Items 17, 30, 33, 34 and 37 are workflow habits that are only partly visible (e.g. via docs, scripts or `.claude/` config).
- Item 20: a git pre-commit hook (e.g. Husky + lint-staged) is deterministic at commit time but does not format per edit inside a session. It satisfies the spirit ("not left to the model") but differs from BP's PostToolUse example.

### Gaps
- BP gives no numeric limit for skills count, rules count or settings size beyond "forty" hooks/deny rules being a smell.
- BP does not address CLAUDE.md content for links to external related repos or plan-tracking docs specifically; judge those with the "can't see from code / would it look" test.
