# Berean architecture

A short map for anyone, human or agent, about to add code. Read it before
adding files or touching `convex/`. Backend rules are in
[`convex/README.md`](../convex/README.md). How to validate a change is in
[`AGENTS.md`](../AGENTS.md).

Berean is a Bible study app. You read ESV passages, write notes anchored to
verses, and memorize verses and passages. It is a React 19 single-page app
(Vite, TanStack Router) on a Convex backend, with a thin
Electron shell for desktop.

React Compiler is **not** enabled, so `useMemo`, `useCallback` and `memo` calls
do real work. Don't remove existing ones as cleanup: some keep effects from
re-running (`InlineVerseEditor` rebuilds its content when `onChange` changes).
Turning the compiler on is a behavior change, not a config tweak. It caches
values read during render, such as `readSearchWorkspaceState()` in `TabBar`,
which would then go stale.

## Map

| Path                                                             | What lives there                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.tsx`                                                   | Entry point: Convex auth provider, query cache provider, router.                                                                                                                                                                                                                                                                               |
| `src/routes/`                                                    | TanStack file routes. Keep them thin: `createFileRoute`, `validateSearch`, and a page component.                                                                                                                                                                                                                                               |
| `src/routeTree.gen.ts`                                           | **Generated** by the TanStack Router Vite plugin. Never edit by hand.                                                                                                                                                                                                                                                                          |
| `src/components/routes/`                                         | Page components (`*-page.tsx`) that route files render.                                                                                                                                                                                                                                                                                        |
| `src/components/home/`                                           | The home page below its opening screen (`login-page.tsx`), and its screenshots. Its words are in `shared/home-page-copy.ts`; the build also writes them into `dist/index.html` for crawlers.                                                                                                                                                   |
| `src/components/bible/`                                          | Chapter header, chapter pager, passage navigator, ESV copyright.                                                                                                                                                                                                                                                                               |
| `src/components/passage/`                                        | The reader: verse rows, notes beside verses, highlights, hearts rail. Hooks in `passage/hooks/`.                                                                                                                                                                                                                                               |
| `src/components/sample/`                                         | The sample chapter at `/sample`, open without an account. It runs the real reader on a stand-in Convex client (`sample-backend.ts`) that saves to this browser; signing in moves that work to the account (`bring-over-sample-work.tsx`, `convex/sampleChapter.ts`). A query or mutation the reader newly needs must be added to the stand-in. |
| `src/components/notes/`                                          | Note editor (autosaving drafts), note model (`model/`), note search dialog.                                                                                                                                                                                                                                                                    |
| `src/components/memory/`                                         | Everything under `/memory`: Today (`today/`), sessions (`practice/`, `passage/`), packs (`packs/`), presets (`presets/`), Memorize sheet (`memorize/`), hearts, progress dashboard (`dashboard/`, `progress/`), drawer, celebrations.                                                                                                          |
| `src/components/search/`                                         | The search workspace (notes by text and tag).                                                                                                                                                                                                                                                                                                  |
| `src/components/year-in-review/`                                 | The yearly recap at `/year-in-review`: player, cards, launch pop-up, toolbar button. Card logic is in `src/lib/year-in-review/`, data in `convex/yearInReview.ts`.                                                                                                                                                                             |
| `src/components/admin-stats/`                                    | Private `/admin` usage graphs. Only the admin account (or the preview anonymous user) can open them; grouping lives in `src/lib/admin-stats.ts`, rows in `convex/adminStats.ts`.                                                                                                                                                               |
| `src/components/verse-ref/`                                      | Verse reference pills, hover previews, reference autocomplete list.                                                                                                                                                                                                                                                                            |
| `src/components/tags/`, `settings/`, `tutorial/`                 | Tag picker; settings page sections; onboarding tours, feature hints and callouts.                                                                                                                                                                                                                                                              |
| `src/components/layout/`                                         | App shell, mode dock, tab bar, theme menu, update indicator.                                                                                                                                                                                                                                                                                   |
| `src/components/legal/`, `feedback/`, `error-fallbacks/`, `dev/` | Legal pages, feedback button, root error UI, dev log.                                                                                                                                                                                                                                                                                          |
| `src/components/ui/`                                             | shadcn/ui primitives (`components.json`). Feature-free.                                                                                                                                                                                                                                                                                        |
| `src/hooks/`                                                     | Hooks. Some are generic (`use-media-query`, `use-debounced-value`); many are older memory and ESV hooks (see "Where new code goes").                                                                                                                                                                                                           |
| `src/lib/`                                                       | Mostly pure TypeScript domain logic with colocated `*.test.ts`. About 60 of these modules also run on the Convex server. A few React context files live here too (`tab-context.tsx`, `theme-provider.tsx`, `use-tabs.ts`, `use-theme.ts`).                                                                                                     |
| `src/test/`                                                      | Vitest setup, layout-test helpers, the shared Convex mock (`convex-mock.ts`), render helper and fixtures for component tests, and the fake Convex `ctx` for server tests (`fake-convex-ctx.ts`).                                                                                                                                               |
| `src/content/`, `src/themes/`                                    | Legal page text; theme definitions.                                                                                                                                                                                                                                                                                                            |
| `shared/`                                                        | Plain TS used by the web app, Convex, `vite.config.ts`, `middleware.ts` and `electron/`: verse ref shapes, ESV parsing, routes, memory presets, build id.                                                                                                                                                                                      |
| `convex/`                                                        | Backend: schema, function modules (`notes.ts`, `verseMemory.ts`, …), auth. See [`convex/README.md`](../convex/README.md).                                                                                                                                                                                                                      |
| `convex/lib/`                                                    | Server helpers that take a Convex `ctx`, plus shared validators (`*Values.ts`).                                                                                                                                                                                                                                                                |
| `convex/_generated/`                                             | **Generated** by `pnpm run codegen` (or `convex dev`). Never edit by hand.                                                                                                                                                                                                                                                                     |
| `electron/`                                                      | Desktop shell, its own package (see `electron/README.md`).                                                                                                                                                                                                                                                                                     |
| `middleware.ts`                                                  | Vercel edge middleware: canonical paths and SPA rewrites.                                                                                                                                                                                                                                                                                      |
| `scripts/`                                                       | Build, deploy and agent scripts (`vercel-build.sh`, `agent-test.sh`, `desktop-check.sh`, …).                                                                                                                                                                                                                                                   |
| `docs/proposals/`                                                | Implementation plans (HTML). Everything else in `docs/` is gitignored except this file.                                                                                                                                                                                                                                                        |

## What runs where

| Code                                                                                                          | Runs in                                        |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `src/components`, `src/hooks`, `src/routes`, most of `src/lib`                                                | Browser (and Electron's web view)              |
| `convex/`                                                                                                     | Convex server only                             |
| `shared/`, and every `src/lib` module that `convex/` or `shared/` imports, directly or through another module | **Both** browser and Convex                    |
| `shared/` modules imported by `vite.config.ts`, `middleware.ts`, `electron/`                                  | Node build, Vercel edge, Electron main process |

The backend graph is larger than `convex/`. Convex functions import about 60
pure modules from `src/lib` (the memory scheduler, `day-time`, the `passage-*`,
`memorize-*` and `pack-*` helpers, `hearted-verse-coverage`, `memory-today`,
the `year-in-review/` builders, `verse-ref-utils`, `bible-books`, and more). Those modules run on the server.

**How to tell if a module is in the backend graph:** run
`node scripts/check-backend-boundary.mjs --list`. It prints every `src/` file
that runs on the server. When in doubt, treat a module as server code.

Rules, all enforced by `pnpm run lint`:

| Rule                                                                                                                                                                                            | Enforced by                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Code reachable from `convex/` or `shared/` doesn't import React or other UI packages, `convex/react`, `src/components`, `src/hooks` or `src/routes`, and doesn't use browser globals.           | `scripts/check-backend-boundary.mjs` (it names the import chain that pulled a file in) |
| `src/lib` and `src/hooks` don't import from `src/components` or `src/routes` (tests may).                                                                                                       | ESLint `no-restricted-imports`                                                         |
| Browser code imports only types from `convex/lib`; it calls the server through `api`.                                                                                                           | ESLint `no-restricted-imports`                                                         |
| A switch over a union with no `default` handles every member.                                                                                                                                   | ESLint `switch-exhaustiveness-check`                                                   |
| Files stay under 800 code lines. Listed files already over are capped at their current size and may only shrink (`OVERSIZED_FILE_CAPS` in `eslint.config.js`); lower a cap when a file shrinks. | ESLint `max-lines`                                                                     |
| Functions, components and hooks have at most 300 code lines. Files with a longer one are capped the same way (`OVERSIZED_FUNCTION_CAPS`).                                                       | ESLint `max-lines-per-function`                                                        |

The Convex tsconfig also has no DOM lib, so `window` and `document` fail
the server typecheck. (`@types/node` still declares `localStorage`, which is
why the boundary script checks globals too.)

Conventions lint doesn't check: modules in the backend graph import each
other with relative paths (`./memory-scheduler`, `../../shared/verse-ref`),
as most of them already do; the rest of `src/` uses `@/`. `shared/` is plain
TypeScript with no React, usable by the web app, Convex and Vite config alike.

## Data flow

**Reading.** Components call a hook; the hook calls `useQuery` with a function
reference from `convex/_generated/api` (imported by relative path). Use
`useQuery` from `convex-helpers/react/cache`, which most of the app uses
(`ConvexQueryCacheProvider` is set up in `src/main.tsx`), not the one from
`convex/react`. Examples:

- `src/components/passage/hooks/use-chapter-notes-data.ts`: reads
  `noteVerseLinks.getNotesForChapter` and `noteDrafts.listForChapter`, merges
  local drafts, and exposes the note mutations to the reader.
- `src/hooks/use-today-model.ts`: reads `memoryHome.today`; the server builds
  the model with the pure `src/lib/memory-today.ts`.

Session pages snapshot their queue at mount with `useFrozenQuery`
(`src/hooks/use-frozen-query.ts`). A Convex mutation doesn't resolve until every
subscribed query that read a written document re-runs, so live queues would make
saving slower as the library grows.

**Writing.** `useMutation(api.module.fn)` in the hook or component. The app
uses no Convex optimistic updates: subscribed queries re-run with the server's
result.

**Time in queries.** Convex queries must be deterministic, so they never call
`Date.now()`. The client passes the clock in:

- `now`: from `useLiveNow()` (`src/hooks/use-live-now.ts`), one frozen session
  clock shared by every memory query. It advances at local midnight and after
  the 6-hour learning lock, not every second. Starting to memorize calls
  `syncSessionNow()` from the same file, so the new rows don't read as locked.
- `tzOffsetMinutes`: `new Date(now).getTimezoneOffset()`.
- `timeZone`: `getViewerTimeZone()` (`src/lib/viewer-timezone.ts`).

**Time in mutations.** The server doesn't trust the device's clock for saved
times. Mutations use the server's `Date.now()`; memory mutations still take a
`now` arg, but don't save it as the time something happened. Practice tries,
notes and highlights also send `saveStamp()`: device id, time zone and `doneAt`,
the moment the work was finished. The server uses `doneAt` only when it falls
after the earlier of the device's last two check-ins and before now, so a try
saved late keeps its real time and local day. See "Time" in
[`convex/README.md`](../convex/README.md) and `convex/lib/dayStamp.ts`.

**Server clock.** `serverClock.checkIn` (`convex/serverClock.ts`) runs when the
signed-in app opens and after each reconnect
(`src/components/layout/server-clock-check-in.tsx`). It records the check-in and
returns server time, and `src/lib/server-clock.ts` keeps the gap between the two
clocks. `useLiveNow()` already includes that gap. Elsewhere, use `checkedNow()`
instead of `Date.now()` to decide what is due or which day it is.

The header of `src/lib/day-time.ts` explains the two day models: an IANA
`timeZone` for exact local midnights (due dates, dashboard buckets), and a fixed
`tzOffsetMinutes` for cheap "same day?" checks (goal pacing, passage frontier).

**Bible text.** Convex tables store verse references, not ESV chapter text. The
exception is `sampleChapterTexts`, a one-day copy of the chapters the signed-out
sample shows, so visitors don't use up the ESV requests readers need.
`convex/esv.ts` has the actions `getPassage` and `getChaptersBatch`, which call
the ESV API with `ESV_API_KEY` and parse with `shared/esv-html.ts`. The client
caches chapters in `sessionStorage` through `getCachedPassage` /
`setCachedPassage` in `src/lib/esv-passage-cache.ts`; use `src/hooks/use-cached-esv-query.ts`
(or `use-esv-passage.ts`, `use-esv-composite-passage.ts`) instead of calling the
action directly. Pointing at a next or previous chapter button prefetches that
chapter (`src/components/bible/use-prefetch-chapter.ts`).

**Browser storage.** Go through `src/lib/browser-storage.ts`. It never throws.
Name new keys `berean:<feature>-<thing>`; older keys keep their exact strings.

**Errors users should see.** The server throws `ConvexError("message")`; the
client shows it with `userFacingErrorMessage(error, fallback)` from
`src/lib/user-facing-error.ts`. A plain `Error` from the server reaches
production users as "Server Error".

## Where new code goes

| You're adding                                                         | Put it in                                                                                                                                  |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Pure domain logic (scheduling, verse math, copy, view models)         | `src/lib/<name>.ts` with `src/lib/<name>.test.ts` beside it.                                                                               |
| Logic that `vite.config.ts`, `middleware.ts` or `electron/` also need | `shared/` (with a test beside it).                                                                                                         |
| A hook for one feature                                                | Next to that feature's components: `src/components/<feature>/hooks/` (as in `passage/`, `search/`) or `src/components/<feature>/use-*.ts`. |
| A generic hook with no feature knowledge                              | `src/hooks/`. Many feature hooks live there today (`use-memorize-start`, `use-today-model`, …); don't add more.                            |
| A page                                                                | `src/components/routes/<name>-page.tsx`, rendered by a thin file in `src/routes/`.                                                         |
| A shadcn primitive                                                    | `src/components/ui/`.                                                                                                                      |
| User-facing Memory wording                                            | `src/lib/memory-copy.ts`, the glossary every Memory surface reads from.                                                                    |
| A Convex function                                                     | The matching `convex/<module>.ts`. Keep the handler thin: auth, load, call helpers, write.                                                 |
| Server helpers that need `ctx`                                        | `convex/lib/<topic>.ts`.                                                                                                                   |
| Rules the server and client both apply                                | `src/lib` (backend-graph rules above), imported by `convex/lib`.                                                                           |
| A validator used by more than one module                              | `convex/lib/*Values.ts` (`publicValues.ts`, `passageValues.ts`).                                                                           |
| A new table or field                                                  | `convex/schema.ts`; read [`convex/README.md`](../convex/README.md) first.                                                                  |

`convex/verseMemory.ts`, `convex/packs.ts` and `convex/seed.ts` are large and
hold logic that new code would put in `convex/lib`. Follow the rule for new
code; don't move old code unless asked.

When a change would push a capped file past its size limit, extract instead of
raising the cap: a hook, a reducer, a sub-component, or pure logic into
`src/lib`. Raise a cap only with a reason in the PR.

## Domain glossary

| Term                           | Meaning                                                                                                                                                                                                                                                       | Main code / table                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heart, hearted verse           | A saved verse or range. Hearting only saves; it never starts memorizing.                                                                                                                                                                                      | `savedVerses`; `convex/savedVerses.ts`, `convex/lib/savedVerses.ts`                                                                               |
| Passage heart                  | The heart row(s), one per chapter, that stand for a memorized passage (`passageMemoryId` set).                                                                                                                                                                | `savedVerses.passageMemoryId`                                                                                                                     |
| From your hearts               | Hearted verses not being memorized.                                                                                                                                                                                                                           | `savedVerses.listNotMemorizing`, `memory/hearts/`                                                                                                 |
| In Memory                      | The user chose to memorize this verse. Source of truth for membership. Anything in Memory must stay covered by a heart.                                                                                                                                       | `verseMemory.inMemory`                                                                                                                            |
| Memorize                       | The one start action: put a verse, range or pack in Memory, hearting it if needed.                                                                                                                                                                            | `convex/lib/memorize.ts` (`memorizeSpan`), `verseMemory.memorize`, `packs.createAndMemorize`, `memory/memorize/`                                  |
| Verse memory status            | `new` → `learning` → `reviewing` → `mastered`. Shown as New, Learning, Memorized, Mastered. Mastered means the interval reached 30 days.                                                                                                                      | `verseMemory.status`; `src/lib/memory-status.ts`; `statusLabel` in `src/lib/memory-copy.ts`                                                       |
| Learn stage, support band      | `learnStage` 0–3: Read, Guided, Challenge, From Memory (internal names). Shown as Read, First letters, Fill in the blanks, From memory, over about three daily sessions.                                                                                      | `SUPPORT_BANDS` in `src/lib/memory-scheduler.ts`; `stepShortLabel` in `memory-copy.ts`                                                            |
| Stage reps                     | Exact reps banked on the current band (Learning), or passes at the current early interval (Reviewing).                                                                                                                                                        | `verseMemory.stageReps`                                                                                                                           |
| Soft lock                      | A Learning verse that finished today's step is locked until its next session (`dueAt` in the future, at least 6 hours).                                                                                                                                       | `isLearningLocked`, `MIN_LEARNING_LOCK_MS`                                                                                                        |
| Ease, interval, due, lapse     | Spaced-repetition fields: ease 1.3–2.1 (starts 1.8), `intervalDays`, `dueAt`, and `lapses` (reviews under 60%).                                                                                                                                               | `src/lib/memory-scheduler.ts`                                                                                                                     |
| Learn / Practice / Review      | Learn: the learning ladder. Review: due Memorized and Mastered verses. Practice: optional extra recall that never changes progress; due verses are left out of it, for Review.                                                                                | `/memory/learn`, `/memory/practice`, `/memory/review`; `verseMemoryReviews.mode` (`"deck"` is legacy Study)                                       |
| Today                          | The Memory home and its blended session: building passages, then verses to learn, then reviews. The queue rail shows those three groups.                                                                                                                      | `memoryHome.today`, `src/lib/memory-today.ts`, `src/lib/memory-today-session.ts`, `memory/today/`                                                 |
| Today carry                    | What a Today session finished earlier the same day, kept in localStorage so counts survive leaving and coming back.                                                                                                                                           | `memory/practice/today-session-carry.ts`                                                                                                          |
| Up next                        | Pack verses waiting to join today's learning.                                                                                                                                                                                                                 | `convex/lib/packUpNext.ts`                                                                                                                        |
| Pack                           | A named group of memory work. A **scope pack** is defined by a scope (books, chapter ranges, optional `passageRange`); a **custom pack** is an ordered verse list.                                                                                            | `packs.kind`, `packVerses`                                                                                                                        |
| Preset, catalog                | Curated collections and chapters to start from. References only.                                                                                                                                                                                              | `shared/memory-presets.ts`, `packs.startPreset`, `packs.presetId`, `memory/presets/`                                                              |
| Passage mode, passage          | A scope pack learned as one passage, piece by piece. Status `building` → `reviewing` → `mastered`.                                                                                                                                                            | `passageMemory`, `convex/passageMemory.ts`, `src/lib/passage-*.ts`, `memory/passage/`                                                             |
| Pieces                         | The passage split into small verse groups, frozen at start. Each is `unreached`, `learning`, `attached` or `solid`.                                                                                                                                           | `passageMemory.pieces`, `src/lib/passage-pieces.ts`                                                                                               |
| Frontier                       | The first piece that isn't solid; where new learning happens.                                                                                                                                                                                                 | `frontierIndex` in `src/lib/passage-frontier.ts`                                                                                                  |
| Rope, warm-up                  | The run of attached and solid pieces from the start. A session with two or more opens by reciting them ("Warm up").                                                                                                                                           | `ropePieceIndexes`, `src/lib/passage-session.ts`                                                                                                  |
| Introduce budget               | At most 5 new pieces per local day per passage.                                                                                                                                                                                                               | `PASSAGE_MAX_ADDS_PER_DAY`, `remainingIntroduces`                                                                                                 |
| Stall repair                   | "Fix a tricky spot": after a missed try, blank only the missed words and a short lead-in.                                                                                                                                                                     | `src/lib/passage-stall.ts`                                                                                                                        |
| Shaky verse                    | In a Memorized passage, a verse under 85% on its own in a counted try, until a later unhinted 85%+. The refresher hints only these.                                                                                                                           | `passageMemory.shakyVerses`, `src/lib/passage-shaky.ts`                                                                                           |
| Refresher                      | A hinted run-through (first letters on half the words, then on every word of the verses that step missed, then From memory), offered before or after a try on a Memorized verse or passage, and in some Learning passage steps.                               | `memory/practice/use-verse-refresher.ts`, `memory-refresher-controls.tsx`                                                                         |
| Stale                          | A Memorized verse overdue by a week or by its own gap (whichever is longer), or with 2 of its last 3 tries under 60%. Gets a more prominent refresher prompt.                                                                                                 | `src/lib/memory-stale.ts`                                                                                                                         |
| Held attempt, hold, apply held | A due Memorized item's first unhinted miss is held instead of counted, so a refresher can follow. A finished refresher replaces it; otherwise it's applied (counted) on Continue, when leaving, on the next load, or by a server backstop. Stopping drops it. | `heldVerseAttempts`, `heldPassageAttempts`; `src/lib/held-verse-attempt.ts`, `convex/lib/held*Attempts.ts`, `use-apply-leftover-held-attempts.ts` |
| Start over                     | Reset a verse or passage to New / unreached. Older history stays but is hidden from the page.                                                                                                                                                                 | `startedOverAt`; `src/lib/memory-start-over.ts`, `verseMemory.startOver`, `passageMemory.startOver`                                               |
| Verse span                     | Plain `{ book, chapter, startVerse, endVerse }`.                                                                                                                                                                                                              | `VerseSpan` in `shared/verse-ref.ts`                                                                                                              |
| Verse ref                      | A span that may target a whole chapter (`scope: "chapter"`), and the stored per-user `verseRefs` row that notes, hearts and memory point at by `verseRefId`.                                                                                                  | `VerseRef` in `shared/verse-ref.ts`; `verseRefs`; `shared/verse-ref-key.ts`                                                                       |
| Chapter note                   | A note anchored to a whole chapter (`scope: "chapter"`, anchor verses 1–1).                                                                                                                                                                                   | `verseRefs.scope`, `noteDrafts.scope`                                                                                                             |
| Note draft                     | An unfinished note, autosaved locally and to Convex, kept off `notes`. Keyed by `clientKey` (a new editor, or `edit/{noteId}`).                                                                                                                               | `noteDrafts`; `src/lib/note-draft.ts`, `src/lib/note-draft-saver.ts` (when it saves), `src/hooks/use-note-draft-autosave.ts`                      |
| Draft tombstone                | A deleted draft's `clientKey`, so a late upsert can't recreate it.                                                                                                                                                                                            | `noteDraftDeletions`                                                                                                                              |
| Verse link                     | A link between two verse refs. Notes link verses inline with `@`; standalone `verseLinks` rows can't be made in the app, but Year in Review reads them.                                                                                                       | `noteInlineVerseLinks`, `verseLinks`                                                                                                              |
| Highlights                     | Colored character ranges inside one verse.                                                                                                                                                                                                                    | `highlights`; `src/lib/highlight-utils.ts`, `passage/highlight-toolbar.tsx`                                                                       |
| Starter vs custom tags         | Starter tags come from a curated library; custom tags are the user's own.                                                                                                                                                                                     | `userTags.source`, `src/lib/starter-tags.ts`, `settings/`                                                                                         |
| Onboarding milestones          | Per-user note and tag totals that gate staged reveals (verse links, starter tags, Search).                                                                                                                                                                    | `userOnboardingMilestones`, `src/lib/staged-onboarding-thresholds.ts`, `tutorial/staged-onboarding-provider.tsx`                                  |
| Tutorial tours, feature hints  | Guided tours (main, advanced search) and one-off hints.                                                                                                                                                                                                       | `userSettings.*OnboardingCompletedAt`, `userFeatureHints`, `src/lib/feature-hints.ts`, `components/tutorial/`                                     |
| Year in Review                 | A recap of one year's notes, links, highlights and memory. Offered December 1 to January 14; Settings lists earlier years. The server returns the year's data, one query per section, and the client builds the cards.                                        | `convex/yearInReview.ts`, `src/lib/year-in-review/`, `userYearInReview`                                                                           |
| Mode dock                      | The floating Notes / Memory switcher with the due badge. Remembers the last place in each mode.                                                                                                                                                               | `layout/mode-dock.tsx`, `src/lib/mode-last-location.ts`                                                                                           |

## Spec IDs in comments

Comments and tests cite IDs such as `R44`, `S11`, `AC10`, `F22`, `F31`. They are
**not** in this repo; `docs/proposals/` doesn't define them. They come from the
plan-of-record GitHub issues each feature was built from, and every issue has
its own numbering:

- `R`, `F`: rows of an issue's flow map. `AC`: its acceptance criteria. `S`:
  its slices (one PR each). `D`, `Q`: its decisions and open questions.
- The same ID means different things in different issues. For example `R*` and
  `S*` come from #346 (Refresh and Start over), `F1`–`F10` near refresher
  hints from #372, `F22`/`F23`/`F25` in the note-draft code from #465, and
  `F29`/`F31` near preview seeds from #353.

When you meet one: `git log -S "<ID>" -- <file>` finds the commit; its message
or PR names the issue (`#346`, "Part of #465"); `gh issue view <n>` shows it.
Treat the code and tests as the current behavior; the issue explains intent.

In new comments, describe the behavior in words. Don't add new IDs. If a link to
the plan helps, cite the issue number (`#465`) rather than a row ID.

## Validation

See [`AGENTS.md`](../AGENTS.md). In short: run `pnpm run agent:check` after
every change.
