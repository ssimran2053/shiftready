#!/usr/bin/env bash
# Bounded feedback only. It lets Claude stop on the second pass, so CI is the real gate.
. "$(dirname "$0")/lib-root.sh"
input=$(cat)
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = "true" ] && exit 0
cwd=$(printf '%s' "$input" | jq -r '.cwd // empty')
cd "$(repo_root "${cwd:-${CLAUDE_PROJECT_DIR:-.}}")" || exit 0
[ -f tsconfig.json ] || exit 0
pnpm tsc --noEmit 1>&2 || exit 2
