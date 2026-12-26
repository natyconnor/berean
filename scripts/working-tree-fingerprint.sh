#!/usr/bin/env bash
# Print a hash of the working tree: HEAD, every uncommitted change to a tracked
# file, and the name and content of every untracked file. Two runs print the same
# hash only when the checks would see the same files.
set -euo pipefail

cd "$(dirname "$0")/.."

{
  git rev-parse HEAD
  git diff --binary HEAD
  git ls-files --others --exclude-standard
  git ls-files --others --exclude-standard -z | xargs -0 git hash-object --
} | git hash-object --stdin
