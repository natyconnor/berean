#!/usr/bin/env bash
# Run the vitest tests related to source files changed on this branch: its
# commits since main, plus staged, unstaged and untracked edits. Part of
# `pnpm run agent:check`; CI still runs the full suite with `pnpm test`.
set -euo pipefail

cd "$(dirname "$0")/.."
base=$(bash scripts/branch-base.sh)

changed=()
while IFS= read -r file; do
  # Deleted files can't be traced; vitest finds tests through the importers.
  [[ -f "$file" ]] && changed+=("$file")
done < <(
  {
    git diff --name-only "$base" -- src shared convex electron middleware.ts
    git ls-files --others --exclude-standard -- src shared convex electron middleware.ts
  } | grep -E '\.(ts|tsx)$' | grep -v '/_generated/' | sort -u
)

if [[ ${#changed[@]} -eq 0 ]]; then
  echo "agent:test skipped: no changed source files."
  exit 0
fi

echo "agent:test: running tests related to ${#changed[@]} changed file(s)."
pnpm exec vitest related --run --passWithNoTests "${changed[@]}"
