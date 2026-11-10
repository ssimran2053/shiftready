# Sourced by hooks. Finds the checkout Claude is working in.
# In a worktree, CLAUDE_PROJECT_DIR can stay on the original checkout, so try the given path first.
repo_root() {
  local dir="$1" top
  while [ -n "$dir" ] && [ ! -d "$dir" ]; do dir=$(dirname "$dir"); done
  top=$(git -C "${dir:-.}" rev-parse --show-toplevel 2>/dev/null)
  printf '%s' "${top:-${dir:-${CLAUDE_PROJECT_DIR:-.}}}"
}
