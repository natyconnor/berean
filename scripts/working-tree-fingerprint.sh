#!/usr/bin/env bash
# Print a hash of every tracked and untracked file as it is now, ignored files
# aside. Two runs print the same hash only when the checks would see the same
# files, so committing what was just checked keeps the hash.
set -euo pipefail

cd "$(dirname "$0")/.."

# Build the tree in a copy of the index, and put the objects it needs in a
# folder of their own, so nothing in the repository changes.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/objects"
cp "$(git rev-parse --git-path index)" "$work/index"

objects=$(cd "$(git rev-parse --git-path objects)" && pwd)
export GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects"
export GIT_OBJECT_DIRECTORY="$work/objects"
export GIT_INDEX_FILE="$work/index"

git add --all
git write-tree
