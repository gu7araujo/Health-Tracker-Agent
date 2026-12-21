#!/bin/sh
# Stop hook: block the turn (exit 2) while typecheck or the fast tests fail.
# Claude Code's own consecutive-block cap stops it from looping forever.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 2
{ npm run -s typecheck && npm run -s test:fast; } 1>&2 || exit 2
# The slow PGlite test (~12 s) runs only when the store has uncommitted changes.
STORE="src/store.ts src/store-postgres.ts test/store-postgres.test.ts"
if [ -n "$(git status --porcelain -- $STORE)" ]; then
  npx tsx test/store-postgres.test.ts 1>&2 || exit 2
fi
