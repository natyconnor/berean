#!/usr/bin/env bash
# Run the vitest tests related to source files changed in the working tree
# (staged, unstaged, or untracked, compared with HEAD). Part of
# `pnpm run agent:check`; CI still runs the full suite with `pnpm test`.
set -euo pipefail

cd "$(dirname "$0")/.."

changed=()
while IFS= read -r file; do
  # Deleted files can't be traced; vitest finds tests through the importers.
  [[ -f "$file" ]] && changed+=("$file")
done < <(
  {
    git diff --name-only HEAD -- src shared convex electron middleware.ts
    git ls-files --others --exclude-standard -- src shared convex electron middleware.ts
  } | grep -E '\.(ts|tsx)$' | grep -v '/_generated/' | sort -u
)

if [[ ${#changed[@]} -eq 0 ]]; then
  echo "agent:test skipped: no changed source files."
  exit 0
fi

echo "agent:test: running tests related to ${#changed[@]} changed file(s)."
pnpm exec vitest related --run --passWithNoTests "${changed[@]}"
