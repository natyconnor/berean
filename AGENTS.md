# Agent Guidelines

This file is the canonical, repository-wide instruction set for coding agents.

## Goals

- Make the smallest correct change that satisfies the request.
- Preserve existing behavior unless the user asks for a behavior change.
- Do not revert or overwrite unrelated user changes.
- Spell names out. Don't invent acronyms or abbreviations for features (`YearInReviewNote`, not a shortened form); well-known ones such as URL, ID, API and ESV are fine.

## Orientation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): where each feature lives, what runs in the browser vs on Convex, where new code goes, and a glossary of domain terms.
- [`convex/README.md`](convex/README.md): backend rules (auth, errors, time arguments, denormalized data to keep in step, migrations, tests).

Read the architecture doc before adding files or touching the backend, and `convex/README.md` before changing anything under `convex/`.

## Workflow

1. Read the relevant files before editing.
2. Keep edits focused and self-explanatory.
3. After any code changes, run `pnpm run agent:check` before finishing the task.
4. If checks fail, fix the issues and rerun the command.
5. Do not treat the task as complete while checks are failing unless the user explicitly says to skip them.

## Validation

Validation is required, not optional. A **stop hook** also runs `pnpm run agent:check` automatically when source files changed and sends failures back to the agent. The check lives in `.cursor/hooks/agent-check-on-stop.sh`; Claude Code runs it through `.claude/hooks/agent-check-on-stop.sh`, which gives up after three failed attempts in a row.

- Main post-change command: `pnpm run agent:check` (format → lint → typecheck → desktop check → tests related to changed files)
- CI also runs: `format:check`, the full `test` suite, and `build` — run these when the change is broad or touches build/test paths
- Individual commands:
  - `pnpm run format` (Prettier, write)
  - `pnpm run format:check` (Prettier, CI parity)
  - `pnpm run lint` (ESLint, including import-direction, file-size and function-length rules, then `scripts/check-backend-boundary.mjs`, which keeps browser-only code out of what Convex imports; see `docs/ARCHITECTURE.md`)
  - `pnpm run typecheck`
  - `pnpm run desktop:check` (typecheck + lint of `electron/`; skipped unless `pnpm --dir electron install` has been run — see `electron/README.md`)
  - `pnpm run agent:test` (`vitest related` for files changed on the branch, committed or not, under `src/`, `shared/`, `convex/`)
  - `pnpm test` (full suite)

Run the full `pnpm test` when the change is risky or broad, or the user asks for it.

Checks are the heaviest thing agents run here, and several worktrees often share one machine. When they all run full checks at once, tests fail on their time limits and have to be run again. So:

- While working, run only the test files you are changing: `pnpm exec vitest run <file>`.
- Run `pnpm run agent:check` once the change is done. It already formats, lints, typechecks and runs the related tests, so don't run those separately on the same code.
- Run one heavy command at a time. Don't run test shards side by side, or lint and typecheck alongside a full test run.
- Before a full `pnpm test`, check `uptime`. If the load average is above the number of cores, add `--maxWorkers=3`.
- If a test times out while the machine is overloaded, rerun that file alone, not the whole suite.

Tests live next to the code they cover as `*.test.ts(x)`; vitest picks them up under `src/` and `shared/`. Node 26 is the supported version (`.nvmrc`, same as CI, Vercel and Convex actions). `electron/` stays on Node 24 types because the desktop app runs on Electron's built-in Node.

Component and hook tests that touch Convex use the shared mock in `src/test/convex-mock.ts`; its header has the pattern to copy. Don't hand-write a mock of `convex/react` or of the generated `api`.

- `convexMock.query(api.x.y)`, `.mutation` and `.action` return a typed `vi.fn`. Calling a function the test didn't set up fails the test; return `LOADING` for a query with no result yet.
- `src/test/render-with-providers.tsx` wraps `render` in the usual providers, and `src/test/fixtures.ts` builds common Convex results.

The `*.layout.test.tsx` suites measure real CSS in headless Chrome and skip when Chrome isn't found at a Linux path. CI runs them, and fails if Chrome is missing; set `CHROME_PATH` to run them locally. See `src/test/find-chrome.ts` for why macOS isn't auto-detected.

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

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
