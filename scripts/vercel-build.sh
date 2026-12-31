#!/usr/bin/env bash
# Vercel build: deploy Convex, then Vite, with VITE_CONVEX_URL set to the
# deployment that was just claimed, then start post-deploy backfills.
set -euo pipefail

args=(
  deploy
  --cmd 'pnpm run build'
  --cmd-url-env-var-name VITE_CONVEX_URL
)

if [[ "${VERCEL_ENV:-}" == "preview" ]]; then
  branch="${VERCEL_GIT_COMMIT_REF:-}"
  if [[ -z "$branch" ]]; then
    echo "VERCEL_GIT_COMMIT_REF is required for preview deploys" >&2
    exit 1
  fi
  # Claim by a hyphenated name. The CLI defaults to the raw git ref (which may
  # contain slashes). Reusing that identifier after a failed first provision can
  # keep later Vercel builds attached to a half-created preview backend.
  preview_name="${branch//\//-}"
  echo "Convex preview name: $preview_name"
  args+=(--preview-name "$preview_name")
fi

pnpm exec convex "${args[@]}"

# Turn on the sample data tools (#353 F29, `/memory?previewSeed=…`) on every
# preview. The server allows them only where this flag is set, so production
# never gets them. Non-fatal: without the flag they fail with a clear error.
if [[ "${VERCEL_ENV:-}" == "preview" ]]; then
  for attempt in 1 2 3; do
    if pnpm exec convex env set BEREAN_ALLOW_PREVIEW_SEED 1 \
      --preview-name "$preview_name"; then
      break
    fi
    echo "Couldn't set BEREAN_ALLOW_PREVIEW_SEED (attempt $attempt); sample data stays off without it" >&2
    sleep 5
  done
  for attempt in 1 2 3; do
    if pnpm exec convex env set BEREAN_ALLOW_PREVIEW_ADMIN_STATS 1 \
      --preview-name "$preview_name"; then
      break
    fi
    echo "Couldn't set BEREAN_ALLOW_PREVIEW_ADMIN_STATS (attempt $attempt); preview admin stats stay off without it" >&2
    sleep 5
  done
fi

# Start post-deploy backfills on the deployment just pushed. Each mutation
# runs one batch and schedules the rest, so this returns quickly. Rerun by
# hand with the same command. With a preview deploy key, --preview-name picks
# that preview; with the production key, --prod (the key's own deployment).
dest_args=(--codegen disable --typecheck disable)
if [[ "${VERCEL_ENV:-}" == "preview" ]]; then
  dest_args+=(--preview-name "$preview_name")
else
  dest_args+=(--prod)
fi

kickoff() {
  local fn="$1"
  for attempt in 1 2 3; do
    if pnpm exec convex run "$fn" '{}' "${dest_args[@]}"; then
      return 0
    fi
    echo "$fn kickoff failed (attempt $attempt)" >&2
    sleep 5
  done
  echo "$fn kickoff failed after 3 attempts" >&2
  return 1
}

kickoff migrations:backfillNoteMilestones
kickoff migrations:backfillPracticeDays
# After practice days: it dates old items with the zone that backfill sets.
kickoff migrations:backfillYearStats
# Hide listed years that no longer meet the 3-of-12 minimum. Runs once.
kickoff migrations:recheckListedYearsForReviewMinimum
if [[ "${VERCEL_ENV:-}" == "preview" ]]; then
  kickoff adminStats:seedPreviewHistory
fi
kickoff migrations:backfillAdminStats
