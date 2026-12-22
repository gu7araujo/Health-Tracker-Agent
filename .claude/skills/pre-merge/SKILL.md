---
name: pre-merge
description: Run the pre-merge checks on the current branch, in order - simplify, code-review, then the privacy-reviewer agent on the final diff.
disable-model-invocation: true
---

# Pre-merge

Run these from the main session, one after the other. The order matters: `simplify` edits code, so the reviews must come after it.

1. **Stop early if there is nothing to do.** Run `.claude/skills/pre-merge/prepare.sh`. If it prints "Nothing to review", say so and stop.
2. **Simplify.** Run the `simplify` skill on the branch's changes against `origin/main`. Then run `npm run typecheck`, `npm run lint`, `npm run format:check` and `npm test`. If an edit broke one, undo that edit.
3. **Code review.** Run the `code-review` skill at `medium` on the same changes. Don't pass `--fix`.
4. **Privacy review.** Run `.claude/skills/pre-merge/prepare.sh --app`, because step 2 may have changed the diff. Start the `privacy-reviewer` agent with the paths it prints: the diff, the history file and, if there is one, the app source. Tell it to check the history file only for secrets, since that code may already be gone. Do this even when `src/` is untouched: a secret can be in any file.
5. **Check the findings.** Open the cited line for each one and drop those that don't hold.

Don't fix findings, commit, push or merge unless asked.

## Report

- What `simplify` changed, and the results of the checks.
- Findings from both reviews in one list, worst first, with `file:line` and the review that found each.
- For a secret found only in the history file: removing the line isn't enough. If it was pushed, it must be revoked. If not, take it out of the commits or unstage it.
- Anything that was skipped or not checked.
- A last line: "Ready to merge" or "Fix first", with the reason.
