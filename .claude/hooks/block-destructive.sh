#!/usr/bin/env bash
# Limited safeguard. It matches a few command strings and can be bypassed.
cmd=$(jq -r '.tool_input.command // empty')
if printf '%s' "$cmd" | grep -qiE '(drop[[:space:]]+table|rm[[:space:]]+-rf[[:space:]]+/|git[[:space:]]+push[[:space:]].*--force|supabase[[:space:]]+db[[:space:]]+reset[[:space:]]+--linked)'; then
  echo "Blocked destructive command" >&2
  exit 2
fi
exit 0
