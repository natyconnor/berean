#!/usr/bin/env bash
# Claude Code Stop hook, wired from .claude/settings.json.
#
# The check itself lives in .cursor/hooks/agent-check-on-stop.sh so both agents
# run the same thing. This adapts its output: Cursor reads a JSON
# `followup_message`, Claude Code reads stderr when the hook exits 2.
#
# It also remembers the last working tree it finished with, so turns that change
# nothing (questions, planning) don't rerun the checks.
set -euo pipefail

MAX_ATTEMPTS=3

cd "$(dirname "$0")/../.."

if ! command -v jq >/dev/null 2>&1; then
  echo "agent-check-on-stop: jq is required" >&2
  exit 1
fi

# True when Claude is already continuing because this hook sent it back.
retrying=$(jq -r '.stop_hook_active // false')

# Per-worktree and never committed.
state_dir=$(git rev-parse --git-path claude-agent-check)
mkdir -p "$state_dir"

fingerprint() {
  {
    git rev-parse HEAD
    git diff HEAD
    git ls-files --others --exclude-standard -z | xargs -0 git hash-object --
  } | git hash-object --stdin
}

if [[ "$(cat "$state_dir/done" 2>/dev/null)" == "$(fingerprint)" ]]; then
  exit 0
fi

result=$(printf '{}' | .cursor/hooks/agent-check-on-stop.sh)
message=$(printf '%s' "$result" | jq -r '.followup_message // empty')

attempts=0
if [[ "$retrying" == "true" ]]; then
  attempts=$(cat "$state_dir/attempts" 2>/dev/null || echo 0)
fi

if [[ -z "$message" ]]; then
  rm -f "$state_dir/attempts"
  # Taken after the run because agent:check formats files.
  fingerprint >"$state_dir/done"
  exit 0
fi

attempts=$((attempts + 1))
if ((attempts >= MAX_ATTEMPTS)); then
  rm -f "$state_dir/attempts"
  fingerprint >"$state_dir/done"
  jq -n --arg n "$MAX_ATTEMPTS" \
    '{systemMessage: "agent:check still fails after \($n) attempts. Run `pnpm run agent:check` to see why."}'
  exit 0
fi

echo "$attempts" >"$state_dir/attempts"
{
  printf '%s\n' "$message"
  echo "If a failure comes from changes you did not make, tell the user instead of editing them."
} >&2
exit 2
