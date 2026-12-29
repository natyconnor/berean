#!/usr/bin/env bash
# Print the commit this branch started from, so checks can cover its commits as
# well as uncommitted edits. Prints HEAD when there is no origin/main to compare
# with (a shallow clone, say).
set -euo pipefail

cd "$(dirname "$0")/.."

git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD
