#!/usr/bin/env bash
# Collects what privacy-reviewer needs, since it can't run git: the branch's diff against origin/main
# (committed, uncommitted and untracked) and, with --app and when src/tools.ts changed, the iPhone app's current source.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
out=dist/pre-merge # gitignored, and inside the project so the agents may read it
rm -rf "$out"
mkdir -p "$out"

git fetch -q origin main
base=$(git merge-base origin/main HEAD)
git diff "$base" > "$out/branch.diff"
git ls-files -z --others --exclude-standard | while IFS= read -r -d '' file; do
  [[ $file == */ ]] && continue # a nested repo, such as a worktree
  git diff --no-index -- /dev/null "$file" >> "$out/branch.diff" || [ $? -eq 1 ] # 1 = "files differ"
done

# What branch.diff can't show but a push would publish: lines added and later removed, and staged content
# that differs from the file on disk.
{
  git log -p --cc --format='commit %h%n%B' "$base..HEAD"
  git diff --cached
} > "$out/history.diff"

if [ ! -s "$out/branch.diff" ] && [ ! -s "$out/history.diff" ]; then
  echo "Nothing to review: no changes against origin/main."
  exit
fi
echo "diff: $out/branch.diff"
echo "history, for secrets only: $out/history.diff"

if [ "${1:-}" = --app ] && grep -q '^diff --git a/src/tools.ts ' "$out/branch.diff"; then
  git clone -q --depth 1 https://github.com/gu7araujo/Health-Tracker-App "$out/app"
  echo "app source: $out/app/HealthTracker"
fi
