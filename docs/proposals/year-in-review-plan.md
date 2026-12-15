# Year in review: live preview behind a feature flag

Goal: build the Wrapped-style "Your 2026 in the Word" recap inside the Berean app, behind a feature flag, reading the signed-in person's real data, so the owner can see how it looks with real data and keep iterating on the ideas. This is a preview build for iteration, not the final shipped feature.

**Reference mock:** `/private/tmp/claude-501/-Users-nathanconnor-dev-berean/583f27d6-0b22-48a7-b8ae-179014778296/scratchpad/year-in-review/index.html`. It's a single HTML file with sample data. Open it in a browser and read its code. It's the visual and interaction spec for every card below. Port the look and behavior; don't port its sample-data generation, except as the fixture described under "Sample mode".

**Visual quality bar:** the cross-reference web card (the 3D ring on a canvas). The owner said "let's make this the standard of visual quality we're going for." Every card should feel that considered:

- custom drawing;
- motion on entry;
- a hover or drag interaction that rewards poking at it;
- legible labels that never clip.

## Ground rules

- Follow `AGENTS.md`, `docs/ARCHITECTURE.md` and `convex/README.md`. Run `pnpm run agent:check` and get it passing before you finish.
- **Read-only.** The preview must not write anything to the user's data.
  - No mutations, no review rows, no notes.
  - The Recite card checks the typed text in the browser only.
  - The Letter card keeps its text in browser storage only (`src/lib/browser-storage.ts`, key `berean:year-in-review-letter-<year>`) and says that saving it as a note comes later.
- **No schema changes** in this phase. Everything is derived from existing tables at read time. The later phase, listed at the end and not built now, adds:
  - stored `memorizedAt` and `masteredAt` fields;
  - a per-user, per-year snapshot table.
- **Never deploy Convex to production** (`convex deploy`), and never push, open a PR, or change Vercel settings. Work on a branch in your worktree. Make local checkpoint commits that end with exactly the line `Written-by: Berean Engineer` and no other attribution lines.
- **Ignore activity from before a Start over** (`startedOverAt` on `verseMemory` and `passageMemory`).
- **Time:** queries never call `Date.now()`. The client passes `timeZone` (and `now` if needed). The server works out the year's local start and end in that time zone using the helpers in `src/lib/day-time.ts`.

## Flag, route, entry point

- Add a `yearInReview` flag in `src/lib/feature-flags.ts`, turned on by `VITE_FEATURE_YEAR_IN_REVIEW=true` or `1`. Follow the existing `study` flag pattern.
  - Update: it can also be switched on per browser from Settings → Labs. Labs stays hidden until the app is opened once with `?labs=1`.
- **Route:** `/year-in-review`. Search params:
  - `year`: defaults to the current year;
  - `sample=1`: loads the fixture data instead of real data.
- Add a gate component like `study-feature-gate.tsx` that redirects to `/` when the flag is off.
- Check whether `shared/` or `middleware.ts` keeps a list of known routes, and register the new one if it does.
- **Entry point:** a small "Your 2026 in the Word" link somewhere sensible, for example the Settings page or the Memory home footer. It shows only when the flag is on.

## Data

Split the reads into a few Convex queries in a new `convex/yearInReview.ts`, one per section. One heavy section then can't break the others, and each stays well under Convex read limits:

| Query      | Reads                                                                                                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| notes      | `notes` (by user, `createdAt` in the year), `noteVerseLinks` and `verseRefs` for each note's book and chapter, word counts, and note text (needed for word of the year and "a line you wrote") |
| links      | `verseLinks` and `noteInlineVerseLinks` in the year, resolved to book, chapter and verse                                                                                                       |
| highlights | `highlights` for the user, filtered to the year: book, chapter, verse, offsets, color, `createdAt`                                                                                             |
| memory     | `verseMemory` (in Memory), `verseMemoryReviews` in the year (`by_userId_createdAt` range), `passageMemory`, `passageReviews` in the year                                                       |

Notes on the queries:

- Each is a thin handler: auth, load, then call pure helpers.
- Put the aggregation logic in pure modules under `src/lib/year-in-review/`, with `*.test.ts` beside them. That covers shelf counts, home chapter, link graph, tokenizing, compass series, memory reconstruction and card eligibility.
- If a table has no index that fits, filter in memory for this preview rather than adding indexes. Note anything that would need an index at scale in your report.
- Check how `highlights` can be queried by user alone. The `by_userId_book_chapter` index takes a `userId`-only prefix.

**Bible text** (highlight phrases, memorized verse text, verse of the year):

- Fetch it on the client through the existing ESV caching hooks (`use-cached-esv-query.ts`, or a batch via `getChaptersBatch`).
- Batch by chapter.
- Work out how highlight `startOffset`/`endOffset` map onto verse text. Look in `src/lib/highlight-utils.ts` and the reader's highlight rendering, then slice exactly the same way.

**Memory history without stored dates:**

- **Memorized date:** the first counted `review`-mode try after `startedOverAt`. For a verse whose status is reviewing or mastered but has no such try in the year, fall back to its last learn-mode try at stage 3.
- **Mastered now:** `status === "mastered"`.
- **Mastered date** (for the climb's green layer): estimate it as the first counted review after which the gap to the next review, or to `intervalDays` for the latest one, reached 30 days. If you can replay the real scheduler in `src/lib/memory-scheduler.ts` over the review log cleanly, prefer that. Say which method you used.
- **"How long they hold":** for each verse at each month end, use the gap between its last counted review before that date and the next one. For the latest review, use the current `intervalDays`. Learning verses go in the Learning band.

## Cards for the live build

Grounds stay per act, as in the mock:

- candle: opening and closing;
- parchment: books and words;
- indigo: the web and compass;
- night: Memory.

The cards use the mock's fixed palettes, not the app theme. Memory colors come from `src/lib/memory-status-style.ts`: amber Learning, sky Memorized, emerald Mastered, with orange for activity. Use Newsreader for scripture, titles and big numbers, and Inter for labels. Check how the app loads fonts first. If Newsreader isn't loaded, load it the way the app loads its other fonts, or ask in your report. Support desktop and tablet first (16:10 stage, 4:3 at ≤1000px); phone only needs not to break. Respect `prefers-reduced-motion`.

Every card is gated on the person's data. A card with too little data is skipped, never shown half-empty.

### Act 0

- **Opening:** the year, plus stat counts for only what they used: notes, verses memorized, highlights, connections.

### Act 1: Where you were

- **Bookshelf (changed):** spine width = the book's verse count, as now.
  - In the mock the height was random decoration. **Now height encodes the number of notes.** Books with no notes are short, uniform, faint stubs. Books with notes rise in proportion to the square root of count ÷ max, filling up to the full shelf height, with the gold deepening as they rise.
  - The top 3 books get labels with leader lines, which must never clip or collide.
  - Hovering any spine shows its name and count.
  - Memory-only users get memorized verses per book instead of notes.
- **Home chapter:** the chapter with the most notes (3 or more). The headline is the note count and how many months it spans, computed from the data. Lane timeline: Notes, Highlights, Memorized, Links, with hover.

### Act 2: What you wrote and marked

- **Words written:** a waffle grid where 1 square = 100 words. Columns: Romans for scale, the book just shorter than their total, "Your notes", and the next two longer books. The number of squares per row adapts so the grid fills the height. It needs approximate book word counts as a static table; the mock has them in its `BOOKS` string. Skip the card under 1,000 words.
- **Cross-reference web (the quality bar):** port the mock's canvas ring as is. That includes:
  - book segments sized by verse count;
  - 7 category colors;
  - Bézier arcs rising in 3D, with a gradient from the start category's color to the end's;
  - drag to rotate, wheel and +/− to zoom, a Top/Tilted toggle, auto-rotate when idle;
  - hover or click a book to see what it links to most;
  - category legend filters;
  - the most-linked verse marked on the ring.

  It needs 5 or more links.

- **Found poem (changed):** all highlights as phrases in Bible order. **Scroll it continuously in an infinite loop.** Render the list twice and wrap `scrollTop` back by one copy's height, so there's no rewind jump. Scrolling pauses on hover, a manual wheel scroll still works, and the "Group by color" toggle loops too. Hovering a phrase shows its reference and date. It needs 10 or more highlights.
- **Each color's word: CUT.** Remove it.
- **NEW: The page you marked most.** Take the chapter with the most highlights and render it as a real page of ESV text with every highlight in place, in its color. Unhighlighted text is set lighter, so the marks carry the page. The caption reads something like "Psalm 23: 7 highlights across 6 verses." Hover shows the date each highlight was made. It's shareable and needs a chapter with 3 or more highlights.
- **NEW: Your year in color.** Twelve month columns, each a stack of small tiles, one per highlight, in that highlight's color and in the order made. It shows how their color habits shifted across the year. Hover shows the phrase and reference, and clicking a color in the legend isolates it. It needs 10 or more highlights across 3 or more months.

### Act 3: Hidden in your heart (Memory)

This act was too long. Show **at most 5** Memory cards: take the first 5 eligible ones from this priority list, so cards lower down act as backups for people whose data doesn't suit the ones above. **Built piece by piece is cut.** Passages appear instead as labeled points on the climb and as marked bricks on the wall.

1. **Hidden in your heart.** Eligible with 1 or more memorized verses. **It must look good at about 10 verses, which is realistic for most people.**
   - At 12 or fewer, the bricks are large and show the reference plus the first few words of the verse.
   - From 13 to 40, it's the mock's wall.
   - Above 40, it's a compact wall.

   The wall always fills its area. Bible order is the default, with an "Order learned" toggle and hover.

2. **How long they hold** (the beeswarm with the month scrubber and Play; the owner likes it). Needs 5 or more memorized verses with reviews in 3 or more months. Dot size scales up when there are few dots (up to about 28px).
3. **When you practiced** (the radial clock and weekday bars). Needs 20 or more tries.
4. **The climb.** Needs 5 or more memorized across 2 or more months.
   - At 15 or fewer verses, draw a step chart where each step is a labeled dot with its reference, labels alternating to avoid collisions.
   - Above that, draw the stacked area chart (Memorized and Mastered).

   Passages are labeled points. Hover gives a crosshair.

5. **Hardest-won verse.** Needs a verse that reached Memorized after 3 or more lapses or 20 or more counted tries.
6. **Your rhythm** (calendar with the longest streak outlined). Needs 10 or more practice days.
7. **Carried with you** (words recited and time spent). Needs 50 or more tries.
8. **The ladder.** Needs 5 or more verses started.

### Act 4: What it was about

- **Word of the year:** counted once per note, highlight or memorized verse, with stop words skipped and plurals merged. It must appear in at least two of the three sources. Show the evidence lanes and one plain sentence on how the word was picked.
- **A line you wrote:** up to 3 sentences from notes that contain the word of the year, each 8 to 40 words. Rank them by: on the verse of the year or home chapter first, then edited on a later day, then length. The person picks one, or skips.
- **Study compass:** across is wide↔deep, the share of each month's notes that fall in its 3 busiest chapters. Up and down is writing↔memorizing, the share of active days spent in Memory. Drop the up-down axis for people who don't use Memory. Months are a trail of dots with hover. It needs notes in 4 or more months.
- **Verse of the year:** the verse with the most kinds of activity, then the most days.

### Act 5: Your response

- **Recite it once more:** check in the browser only, using LCS word diff, with a First letters hint.
- **Letter to next year:** browser storage only, as above.
- **End:** summary tiles for only what they used.

## Iteration aids (important: the owner wants to keep iterating)

- **Sample mode (`?sample=1`):** port the mock's sample data into a fixture module so the same components render without a login. That's also what you use to check layouts in headless Chrome.
- **Card notes panel**, shown under the stage, like the mock's details panel and storyboard:
  - every card, including skipped ones with the reason they were skipped (for example "8 highlights, needs 10");
  - the raw numbers behind the card on screen;
  - which Memory cards were picked from the priority list.
- **Keyboard and click:** ← and → or clicking the card sides to move between cards; clicking a storyboard entry to jump to that card.
- **Share buttons:** stubbed with a toast ("Exports this card as an image"), as in the mock.

## Done means

- The flag is off by default, so nothing changes for users. With `VITE_FEATURE_YEAR_IN_REVIEW=true` in `.env.local` and `pnpm dev`, `/year-in-review` renders real data for the signed-in account, and `?sample=1` renders the fixture.
- `pnpm run agent:check` passes, and the pure builders have tests.
- You've checked the cards with headless Chrome at 1440×900 and 1024×768 using sample mode, and also with a reduced fixture (about 10 memorized verses, about 15 highlights, about 12 notes) to prove the small-count layouts look good.
- The report says:
  - what was built and the branch name;
  - how to enable it;
  - **which Convex deployment `pnpm dev` talks to, and exactly what the owner must do to see their production data** (for example, whether the new queries would need deploying to the production deployment). Don't do that step yourself;
  - anything approximated (memorized and mastered dates) and how;
  - anything that would need an index or the snapshot table at scale.

## Later phase (not now)

- Store `memorizedAt` and `masteredAt` on `verseMemory` and `passageMemory`.
- A `yearInReviewSnapshots` table, per user per year, kept for future years.
- Share-as-image export.
- Cross-user stats that aren't competitive.
- The letter saved as a note and shown at the start of next year's recap.

**Backlog highlight ideas:**

- "Highlighted, then memorized": verses they highlighted that later went into Memory.
- Colors by section of the Bible, as small rings.
- The longest single highlight.
