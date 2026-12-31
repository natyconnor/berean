import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type {
  YearInReviewHeart,
  YearInReviewHighlight,
  YearInReviewLink,
  YearInReviewNote,
  YearInReviewPassage,
  YearInReviewRef,
  YearInReviewVerseMemory,
} from "../../src/lib/year-in-review/types";
import {
  localDateInYear,
  resolveItemStamp,
  widenCreatedAtRange,
} from "../../src/lib/year-in-review/stamp";
import { readUserTimeState } from "./dayStamp";
import { passagePiecesAsMembers } from "./packs";

/**
 * Read-only loaders for the Year in review page. Each returns the raw
 * shapes in `src/lib/year-in-review/types.ts`, filtered to `[start, end)`
 * and to activity after any Start over; the pure builders do the rest.
 *
 * Each `loadYear*` reads the table and a `toYearInReview*` turns rows into
 * those shapes. The nightly stats job (`lib/yearStats.ts`) passes the same
 * `toYearInReview*` a page of rows at a time, so both count the same things.
 *
 * Both read only rows created around the year (`widenCreatedAtRange`), then the
 * mapping keeps those whose local date is in it. The exceptions are the user's
 * in-Memory verses and passages, which are read whole: one started in any year
 * can have tries in this one.
 */

type Range = { start: number; end: number };

export type YearBound = {
  year: number;
  viewerZone: string;
  range: Range;
};

async function stampFallbackZone(
  ctx: QueryCtx,
  userId: Id<"users">,
  viewerZone: string,
): Promise<string> {
  const state = await readUserTimeState(ctx, userId);
  return state?.legacyTimeZone ?? viewerZone;
}

function withStamp<T extends { createdAt: number }>(
  row: T & { localDate?: string; timeZone?: string },
  legacyZone: string | undefined,
  viewerZone: string,
): { localDate: string; timeZone: string } {
  return resolveItemStamp(row, legacyZone, viewerZone);
}

function toRef(row: Doc<"verseRefs">): YearInReviewRef {
  return {
    book: row.book,
    chapter: row.chapter,
    startVerse: row.startVerse,
    endVerse: row.endVerse,
    ...(row.scope ? { scope: row.scope } : {}),
  };
}

/** Memoized `verseRefs` lookups for one query, checked against the owner. */
function refLoader(ctx: QueryCtx, userId: Id<"users">) {
  const cache = new Map<string, Promise<YearInReviewRef | null>>();
  return (id: Id<"verseRefs">) => {
    let hit = cache.get(id);
    if (!hit) {
      hit = ctx.db
        .get(id)
        .then((row) => (row && row.userId === userId ? toRef(row) : null));
      cache.set(id, hit);
    }
    return hit;
  };
}

async function noteAnchors(
  ctx: QueryCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
  loadRef: ReturnType<typeof refLoader>,
): Promise<YearInReviewRef[]> {
  const rows = await ctx.db
    .query("noteVerseLinks")
    .withIndex("by_userId_noteId", (q) =>
      q.eq("userId", userId).eq("noteId", noteId),
    )
    .collect();
  const refs = await Promise.all(rows.map((r) => loadRef(r.verseRefId)));
  return refs.filter((r): r is YearInReviewRef => r !== null);
}

export async function loadYearNotes(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<YearInReviewNote[]> {
  const { start, end } = widenCreatedAtRange(bound.range);
  const rows = await ctx.db
    .query("notes")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  return await toYearInReviewNotes(ctx, userId, bound, rows);
}

export async function toYearInReviewNotes(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"notes">[],
): Promise<YearInReviewNote[]> {
  const loadRef = refLoader(ctx, userId);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const out: YearInReviewNote[] = [];
  for (const n of rows) {
    const stamp = withStamp(n, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    out.push({
      id: n._id,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      text: n.content,
      refs: await noteAnchors(ctx, userId, n._id, loadRef),
      localDate: stamp.localDate,
      timeZone: stamp.timeZone,
    });
  }
  return out;
}

export async function loadYearLinks(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<YearInReviewLink[]> {
  const { start, end } = widenCreatedAtRange(bound.range);
  const verseLinks = await ctx.db
    .query("verseLinks")
    .withIndex("by_userId", (q) =>
      q
        .eq("userId", userId)
        .gte("_creationTime", start)
        .lt("_creationTime", end),
    )
    .collect();
  const inline = await ctx.db
    .query("noteInlineVerseLinks")
    .withIndex("by_userId", (q) =>
      q
        .eq("userId", userId)
        .gte("_creationTime", start)
        .lt("_creationTime", end),
    )
    .collect();
  return [
    ...(await toYearInReviewVerseLinks(ctx, userId, bound, verseLinks)),
    ...(await toYearInReviewInlineLinks(ctx, userId, bound, inline)),
  ];
}

/** Links have no stamp of their own: the creation time places them. */
async function linkPlacer(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
) {
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  return (createdAt: number) => {
    const stamp = withStamp({ createdAt }, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) return null;
    return stamp;
  };
}

export async function toYearInReviewVerseLinks(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"verseLinks">[],
): Promise<YearInReviewLink[]> {
  const loadRef = refLoader(ctx, userId);
  const place = await linkPlacer(ctx, userId, bound);
  const out: YearInReviewLink[] = [];
  for (const l of rows) {
    const stamp = place(l._creationTime);
    if (!stamp) continue;
    const [a, b] = await Promise.all([
      loadRef(l.verseRefId1),
      loadRef(l.verseRefId2),
    ]);
    if (a && b) {
      out.push({
        id: l._id,
        a,
        b,
        createdAt: l._creationTime,
        localDate: stamp.localDate,
        timeZone: stamp.timeZone,
      });
    }
  }
  return out;
}

/** An @ link inside a note joins the note's anchor verse to the linked verse. */
export async function toYearInReviewInlineLinks(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"noteInlineVerseLinks">[],
): Promise<YearInReviewLink[]> {
  const loadRef = refLoader(ctx, userId);
  const place = await linkPlacer(ctx, userId, bound);
  const out: YearInReviewLink[] = [];
  const anchors = new Map<string, Promise<YearInReviewRef[]>>();
  for (const l of rows) {
    const stamp = place(l._creationTime);
    if (!stamp) continue;
    let pending = anchors.get(l.noteId);
    if (!pending) {
      pending = noteAnchors(ctx, userId, l.noteId, loadRef);
      anchors.set(l.noteId, pending);
    }
    const [from, to] = await Promise.all([pending, loadRef(l.verseRefId)]);
    const a = from[0];
    if (!a || !to) continue;
    if (
      a.book === to.book &&
      a.chapter === to.chapter &&
      a.startVerse === to.startVerse
    ) {
      continue;
    }
    out.push({
      id: l._id,
      a,
      b: to,
      createdAt: l._creationTime,
      localDate: stamp.localDate,
      timeZone: stamp.timeZone,
    });
  }
  return out;
}

export async function loadYearHighlights(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<{
  highlights: YearInReviewHighlight[];
  hearts: YearInReviewHeart[];
}> {
  const { start, end } = widenCreatedAtRange(bound.range);
  const highlightRows = await ctx.db
    .query("highlights")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  const heartRows = await ctx.db
    .query("savedVerses")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  return {
    highlights: await toYearInReviewHighlights(
      ctx,
      userId,
      bound,
      highlightRows,
    ),
    hearts: await toYearInReviewHearts(ctx, userId, bound, heartRows),
  };
}

export async function toYearInReviewHighlights(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"highlights">[],
): Promise<YearInReviewHighlight[]> {
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const out: YearInReviewHighlight[] = [];
  for (const h of rows) {
    const stamp = withStamp(h, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    out.push({
      id: h._id,
      book: h.book,
      chapter: h.chapter,
      verse: h.verse,
      startOffset: h.startOffset,
      endOffset: h.endOffset,
      color: h.color,
      createdAt: h.createdAt,
      localDate: stamp.localDate,
      timeZone: stamp.timeZone,
    });
  }
  return out;
}

export async function toYearInReviewHearts(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"savedVerses">[],
): Promise<YearInReviewHeart[]> {
  const loadRef = refLoader(ctx, userId);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const out: YearInReviewHeart[] = [];
  for (const h of rows) {
    const stamp = withStamp(h, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    const ref = await loadRef(h.verseRefId);
    if (ref) {
      out.push({
        ref,
        createdAt: h.createdAt,
        localDate: stamp.localDate,
        timeZone: stamp.timeZone,
      });
    }
  }
  return out;
}

type BeforeYearTry = {
  createdAt: number;
  localDate: string;
  timeZone: string;
};

async function verseBeforeYear(
  ctx: QueryCtx,
  vm: Doc<"verseMemory">,
  bound: YearBound,
  legacyZone: string | undefined,
): Promise<{ firstReview?: BeforeYearTry; lastTry?: BeforeYearTry }> {
  const from = vm.startedOverAt ?? 0;
  const yearStart = bound.range.start;
  const widened = widenCreatedAtRange(bound.range);
  const safeBefore = widened.start;
  const edgeEnd = yearStart + (yearStart - widened.start);
  if (from >= edgeEnd) return {};
  const yearStartKey = `${bound.year}-01-01`;

  const before = (end: number) =>
    ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_verseMemoryId_createdAt", (q) =>
        q
          .eq("verseMemoryId", vm._id)
          .gte("createdAt", from)
          .lt("createdAt", end),
      );

  let lastSafe: Doc<"verseMemoryReviews"> | null = null;
  let firstReviewSafe: Doc<"verseMemoryReviews"> | null = null;
  if (from < safeBefore) {
    [lastSafe, firstReviewSafe] = await Promise.all([
      before(safeBefore)
        .order("desc")
        .filter((q) => q.neq(q.field("holdSchedule"), true))
        .first(),
      before(safeBefore)
        .filter((q) =>
          q.and(
            q.eq(q.field("mode"), "review"),
            q.neq(q.field("holdSchedule"), true),
          ),
        )
        .first(),
    ]);
  }

  const edgeFrom = Math.max(from, safeBefore);
  const edge =
    edgeFrom >= edgeEnd
      ? []
      : await ctx.db
          .query("verseMemoryReviews")
          .withIndex("by_verseMemoryId_createdAt", (q) =>
            q
              .eq("verseMemoryId", vm._id)
              .gte("createdAt", edgeFrom)
              .lt("createdAt", edgeEnd),
          )
          .collect();
  const priorEdge = edge.filter((r) => {
    if (r.holdSchedule) return false;
    return withStamp(r, legacyZone, bound.viewerZone).localDate < yearStartKey;
  });

  const last = priorEdge[priorEdge.length - 1] ?? lastSafe;
  const firstReview =
    firstReviewSafe ?? priorEdge.find((r) => r.mode === "review") ?? null;
  const stamp = (row: Doc<"verseMemoryReviews">): BeforeYearTry => ({
    createdAt: row.createdAt,
    ...withStamp(row, legacyZone, bound.viewerZone),
  });
  return {
    ...(firstReview ? { firstReview: stamp(firstReview) } : {}),
    ...(last ? { lastTry: stamp(last) } : {}),
  };
}

/**
 * What the verse did after the year: its first counted Review, and whether it
 * was still being learned (a Learn try came before that Review). `lastTryAt` is
 * its last try in the year, which another time zone can put past the year's end.
 */
async function verseAfterYear(
  ctx: QueryCtx,
  vm: Doc<"verseMemory">,
  bound: YearBound,
  lastTryAt: number,
): Promise<{ firstReviewAt?: number; learning?: true }> {
  if ((vm.lastReviewedAt ?? 0) < bound.range.end) return {};
  const firstTry = (mode: "learn" | "review") =>
    ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_verseMemoryId_createdAt", (q) =>
        q
          .eq("verseMemoryId", vm._id)
          .gte("createdAt", Math.max(bound.range.end, lastTryAt + 1)),
      )
      .filter((q) =>
        q.and(
          q.eq(q.field("mode"), mode),
          q.neq(q.field("holdSchedule"), true),
        ),
      )
      .first();
  const [learn, review] = await Promise.all([
    firstTry("learn"),
    firstTry("review"),
  ]);
  return {
    ...(review ? { firstReviewAt: review.createdAt } : {}),
    ...(learn && (!review || learn.createdAt < review.createdAt)
      ? { learning: true as const }
      : {}),
  };
}

function tryStamp<
  T extends { createdAt: number; localDate?: string; timeZone?: string },
>(row: T, legacyZone: string | undefined, viewerZone: string) {
  const stamp = withStamp(row, legacyZone, viewerZone);
  return {
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
  };
}

/**
 * When a passage was memorized: the try that completed it, or for passages
 * from before the "by heart" moment existed, the first Review. The same
 * answer whichever year is being viewed, so a passage counts in one year.
 */
export async function passageMemorized(
  ctx: QueryCtx,
  p: Doc<"passageMemory">,
): Promise<{
  createdAt: number;
  localDate?: string;
  timeZone?: string;
} | null> {
  if (p.status === "building") return null;
  const since = p.startedOverAt ?? 0;
  const celebratedAt = p.celebrationPendingAt ?? p.celebratedAt;
  if (celebratedAt === undefined) {
    const tries = await ctx.db
      .query("passageReviews")
      .withIndex("by_packId", (q) => q.eq("packId", p.packId))
      .collect();
    // A late save's row is newer than its try, so compare when they happened.
    let first: Doc<"passageReviews"> | null = null;
    for (const r of tries) {
      if (r.passageMemoryId !== p._id || r.kind !== "review") continue;
      if (r.createdAt < since) continue;
      if (!first || r.createdAt < first.createdAt) first = r;
    }
    return first;
  }
  if (celebratedAt < since) return null;
  // The moment has no stamp and can be shown days late; the last try before
  // it is the one that completed the passage.
  const completing = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", p.userId)
        .gte("createdAt", since)
        .lte("createdAt", celebratedAt),
    )
    .order("desc")
    .filter((q) => q.eq(q.field("passageMemoryId"), p._id))
    .first();
  return completing ?? { createdAt: celebratedAt };
}

/**
 * A Mastered passage's first Review after a past year, which shows whether it
 * was already Mastered by the year's end. `lastTryAt` is as in `verseAfterYear`.
 */
async function firstPassageReviewAfterYear(
  ctx: QueryCtx,
  p: Doc<"passageMemory">,
  bound: YearBound,
  lastTryAt: number,
): Promise<number | null> {
  if (p.status !== "mastered") return null;
  if ((p.lastSessionAt ?? 0) < bound.range.end) return null;
  const from = Math.max(bound.range.end, lastTryAt + 1, p.startedOverAt ?? 0);
  const tries = await ctx.db
    .query("passageReviews")
    .withIndex("by_packId", (q) => q.eq("packId", p.packId))
    .collect();
  const reviewTimes = tries
    .filter(
      (r) =>
        r.passageMemoryId === p._id &&
        r.kind === "review" &&
        r.createdAt >= from,
    )
    .map((r) => r.createdAt);
  return reviewTimes.length > 0 ? Math.min(...reviewTimes) : null;
}

export async function loadYearMemory(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<{
  verses: YearInReviewVerseMemory[];
  passages: YearInReviewPassage[];
}> {
  const widened = widenCreatedAtRange(bound.range);
  const verseRows = await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_inMemory", (q) =>
      q.eq("userId", userId).eq("inMemory", true),
    )
    .collect();
  const verseReviews = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", userId)
        .gte("createdAt", widened.start)
        .lt("createdAt", widened.end),
    )
    .collect();
  const passageRows = await ctx.db
    .query("passageMemory")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  const passageReviews = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", userId)
        .gte("createdAt", widened.start)
        .lt("createdAt", widened.end),
    )
    .collect();
  return {
    verses: await toYearInReviewVerses(
      ctx,
      userId,
      bound,
      verseRows,
      verseReviews,
    ),
    passages: await toYearInReviewPassages(
      ctx,
      userId,
      bound,
      passageRows,
      passageReviews,
    ),
  };
}

/** `reviews`: the year's tries of these `rows`, oldest first. */
export async function toYearInReviewVerses(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"verseMemory">[],
  reviews: Doc<"verseMemoryReviews">[],
): Promise<YearInReviewVerseMemory[]> {
  const loadRef = refLoader(ctx, userId);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const byVerse = new Map<string, Doc<"verseMemoryReviews">[]>();
  for (const r of reviews) {
    if (r.holdSchedule) continue;
    const stamp = tryStamp(r, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    const list = byVerse.get(r.verseMemoryId) ?? [];
    list.push(r);
    byVerse.set(r.verseMemoryId, list);
  }
  const verses: YearInReviewVerseMemory[] = [];
  for (const vm of rows) {
    const ref = await loadRef(vm.verseRefId);
    if (!ref) continue;
    const since = vm.startedOverAt ?? 0;
    const tries = (byVerse.get(vm._id) ?? [])
      .filter((r) => r.createdAt >= since)
      .map((r) => {
        const stamp = tryStamp(r, legacyZone, bound.viewerZone);
        return {
          t: r.createdAt,
          mode: r.mode,
          accuracy: r.accuracy,
          stage: r.stage,
          ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
          localDate: stamp.localDate,
          timeZone: stamp.timeZone,
        };
      });
    const before = await verseBeforeYear(ctx, vm, bound, legacyZone);
    if (tries.length === 0 && vm.createdAt >= bound.range.end) continue;
    const after = await verseAfterYear(ctx, vm, bound, tries.at(-1)?.t ?? 0);
    verses.push({
      id: vm._id,
      ref,
      status: vm.status,
      learnStage: vm.learnStage,
      intervalDays: vm.intervalDays,
      ...(before.firstReview
        ? {
            firstReviewBeforeYearAt: before.firstReview.createdAt,
            firstReviewBeforeYearLocalDate: before.firstReview.localDate,
            firstReviewBeforeYearTimeZone: before.firstReview.timeZone,
          }
        : {}),
      ...(before.lastTry
        ? {
            lastTryBeforeYearAt: before.lastTry.createdAt,
            lastTryBeforeYearLocalDate: before.lastTry.localDate,
            lastTryBeforeYearTimeZone: before.lastTry.timeZone,
          }
        : {}),
      ...(after.firstReviewAt !== undefined
        ? { firstReviewAfterYearAt: after.firstReviewAt }
        : {}),
      ...(after.learning ? { learningAfterYear: true } : {}),
      tries,
    });
  }
  return verses;
}

/** `reviews`: the year's tries of these `rows`, oldest first. */
export async function toYearInReviewPassages(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
  rows: Doc<"passageMemory">[],
  reviews: Doc<"passageReviews">[],
): Promise<YearInReviewPassage[]> {
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const passages: YearInReviewPassage[] = [];
  for (const p of rows) {
    const pack = await ctx.db.get(p.packId);
    if (!pack || pack.userId !== userId) continue;
    const since = p.startedOverAt ?? 0;
    const tries = reviews
      .filter((r) => r.passageMemoryId === p._id && r.createdAt >= since)
      .map((r) => {
        const stamp = tryStamp(r, legacyZone, bound.viewerZone);
        return {
          t: r.createdAt,
          kind: r.kind,
          accuracy: r.accuracy,
          ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
          localDate: stamp.localDate,
          timeZone: stamp.timeZone,
        };
      })
      .filter((t) => localDateInYear(t.localDate, bound.year));
    const memorized = await passageMemorized(ctx, p);
    const memorizedStamp =
      memorized && withStamp(memorized, legacyZone, bound.viewerZone);
    const reviewAfterYearAt = await firstPassageReviewAfterYear(
      ctx,
      p,
      bound,
      tries.at(-1)?.t ?? 0,
    );
    passages.push({
      id: p._id,
      name: pack.name,
      status: p.status,
      pieces: passagePiecesAsMembers(p.pieces),
      ...(memorized && memorizedStamp
        ? {
            memorizedAt: memorized.createdAt,
            memorizedLocalDate: memorizedStamp.localDate,
            memorizedTimeZone: memorizedStamp.timeZone,
          }
        : {}),
      ...(reviewAfterYearAt !== null
        ? { firstReviewAfterYearAt: reviewAfterYearAt }
        : {}),
      tries,
    });
  }
  return passages;
}

async function loadYearInReviewRow(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  year: number,
) {
  return await ctx.db
    .query("userYearInReview")
    .withIndex("by_userId_year", (q) => q.eq("userId", userId).eq("year", year))
    .first();
}

export async function loadYearInReviewState(
  ctx: QueryCtx,
  userId: Id<"users">,
  year: number,
): Promise<{ modalDismissed: boolean; opened: boolean }> {
  const row = await loadYearInReviewRow(ctx, userId, year);
  return {
    modalDismissed: row?.modalDismissedAt !== undefined,
    opened: row?.openedAt !== undefined,
  };
}

export async function dismissYearInReviewModal(
  ctx: MutationCtx,
  userId: Id<"users">,
  year: number,
  now: number,
): Promise<void> {
  const row = await loadYearInReviewRow(ctx, userId, year);
  if (row) {
    if (row.modalDismissedAt === undefined) {
      await ctx.db.patch(row._id, { modalDismissedAt: now });
    }
    return;
  }
  await ctx.db.insert("userYearInReview", {
    userId,
    year,
    modalDismissedAt: now,
  });
}

export async function markYearInReviewOpened(
  ctx: MutationCtx,
  userId: Id<"users">,
  year: number,
  now: number,
): Promise<void> {
  const row = await loadYearInReviewRow(ctx, userId, year);
  if (row) {
    const patch: { openedAt?: number; modalDismissedAt?: number } = {};
    if (row.openedAt === undefined) patch.openedAt = now;
    if (row.modalDismissedAt === undefined) patch.modalDismissedAt = now;
    if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
    return;
  }
  await ctx.db.insert("userYearInReview", {
    userId,
    year,
    openedAt: now,
    modalDismissedAt: now,
  });
}
