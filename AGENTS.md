# Agent Guidelines

This file is the canonical, repository-wide instruction set for coding agents.

## Goals

- Make the smallest correct change that satisfies the request.
- Preserve existing behavior unless the user asks for a behavior change.
- Do not revert or overwrite unrelated user changes.

## Workflow

1. Read the relevant files before editing.
2. Keep edits focused and self-explanatory.
3. After any code changes, run `pnpm run agent:check` before finishing the task.
4. If checks fail, fix the issues and rerun the command.
5. Do not treat the task as complete while checks are failing unless the user explicitly says to skip them.

## Validation

Validation is required, not optional. A Cursor **stop hook** (`.cursor/hooks/agent-check-on-stop.sh`) also runs `pnpm run agent:check` automatically when source files changed and will loop the agent back with failures until checks pass.

- Main post-change command: `pnpm run agent:check` (format → lint → typecheck → desktop check → tests related to changed files)
- CI also runs: `format:check`, the full `test` suite, and `build` — run these when the change is broad or touches build/test paths
- Individual commands:
  - `pnpm run format` (Prettier, write)
  - `pnpm run format:check` (Prettier, CI parity)
  - `pnpm run lint`
  - `pnpm run typecheck`
  - `pnpm run desktop:check` (typecheck + lint of `electron/`; skipped unless `pnpm --dir electron install` has been run — see `electron/README.md`)
  - `pnpm run agent:test` (`vitest related` for changed and new files under `src/`, `shared/`, `convex/`)
  - `pnpm test` (full suite)

Run the full `pnpm test` when the change is risky or broad, or the user asks for it.

Tests live next to the code they cover as `*.test.ts(x)`; vitest picks them up under `src/` and `shared/`. Node 24 is the supported version (`.nvmrc`, same as CI). Node 25 also works: `vite.config.ts` passes `--no-webstorage` to test workers there.

The `*.layout.test.tsx` suites measure real CSS in headless Chrome and skip when Chrome isn't found at a Linux path. CI runs them; set `CHROME_PATH` to run them locally. See `src/test/find-chrome.ts` for why macOS isn't auto-detected.

## Safety

- Never commit or push unless the user explicitly asks.
- Never add secrets, API keys, or `.env` contents to source control.
- Ask before making broad refactors or destructive changes.

## Running a multi-PR implementation plan

When asked to auto-build a numbered-PR plan (e.g. one in `docs/proposals/`), use
the `run-implementation-plan` skill (`.cursor/skills/run-implementation-plan/`).
Deploy one subagent per PR, in order; gate each with `pnpm run agent:check` (and
`pnpm test` where relevant) before advancing. Checkpoint each PR as a local
commit but **never push or open a PR** — the user tests the finished branch and
delivers it themselves.

## Repo Notes

- Dev server: `pnpm dev`
- Frontend build: `pnpm run build`
- Convex codegen: `pnpm run codegen`
