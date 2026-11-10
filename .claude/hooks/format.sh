#!/usr/bin/env bash
# Formats one edited file in the checkout that holds it. Reports real formatter failures.
. "$(dirname "$0")/lib-root.sh"
file=$(jq -r '.tool_input.file_path // empty')
[ -n "$file" ] && [ -f "$file" ] || exit 0
case "$file" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.json|*.css|*.md|*.yaml|*.yml) ;;
  *) exit 0 ;;
esac
cd "$(repo_root "$(dirname "$file")")" || exit 0
[ -x node_modules/.bin/prettier ] || exit 0
if ! out=$(node_modules/.bin/prettier --write -- "$file" 2>&1); then
  printf 'Prettier failed for %s:\n%s\n' "$file" "$out" >&2
  exit 2
fi
exit 0
