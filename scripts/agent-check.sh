#!/usr/bin/env bash
# The post-change check behind `pnpm run agent:check`: format, lint, typecheck,
# desktop check, then the tests related to changed files.
#
# A pass is recorded with a fingerprint of the working tree, so the stop hooks
# don't repeat the same checks on the same files. Running this by hand always
# runs everything.
set -euo pipefail

cd "$(dirname "$0")/.."

# Per-worktree and never committed.
passed_file=$(git rev-parse --git-path agent-check-passed)
rm -f "$passed_file"

pnpm run format

# Taken after formatting, which changes files, and compared again at the end:
# an edit made while the checks ran may not have been checked.
before=$(bash scripts/working-tree-fingerprint.sh)

pnpm run lint
pnpm run typecheck
pnpm run desktop:check
pnpm run agent:test

if [[ "$(bash scripts/working-tree-fingerprint.sh)" == "$before" ]]; then
  printf '%s\n' "$before" >"$passed_file"
fi
