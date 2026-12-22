import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { bookIndex } from "../../src/lib/year-in-review/books";
import type {
  YirHeart,
  YirHighlight,
  YirLink,
  YirNote,
  YirPassage,
  YirRef,
  YirVerseMemory,
} from "../../src/lib/year-in-review/types";
import {
  localDateInYear,
  resolveItemStamp,
  widenCreatedAtRange,
} from "../../src/lib/year-in-review/stamp";
import { readUserTimeState } from "./dayStamp";

/**
 * Read-only loaders for the Year in review preview. Each returns the raw
 * shapes in `src/lib/year-in-review/types.ts`, filtered to `[start, end)`
 * and to activity after any Start over; the pure builders do the rest.
 *
 * Tables without a fitting index are read in full for the user and filtered
 * here (notes, verseLinks, noteInlineVerseLinks, highlights, passageMemory).
 * Fine for a preview; at scale they want `by_userId_createdAt` indexes or a
 * per-year snapshot table.
 */

type Range = { start: number; end: number };
const inRange = (ts: number, r: Range) => ts >= r.start && ts < r.end;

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

function toRef(row: Doc<"verseRefs">): YirRef {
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
  const cache = new Map<string, Promise<YirRef | null>>();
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
): Promise<YirRef[]> {
  const rows = await ctx.db
    .query("noteVerseLinks")
    .withIndex("by_userId_noteId", (q) =>
      q.eq("userId", userId).eq("noteId", noteId),
    )
    .collect();
  const refs = await Promise.all(rows.map((r) => loadRef(r.verseRefId)));
  return refs.filter((r): r is YirRef => r !== null);
}

export async function loadYearNotes(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<YirNote[]> {
  const loadRef = refLoader(ctx, userId);
  const widened = widenCreatedAtRange(bound.range);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const notes = (
    await ctx.db
      .query("notes")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((n) => inRange(n.createdAt, widened));
  const out: YirNote[] = [];
  for (const n of notes) {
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
): Promise<YirLink[]> {
  const loadRef = refLoader(ctx, userId);
  const widened = widenCreatedAtRange(bound.range);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const place = (createdAt: number) => {
    const stamp = withStamp({ createdAt }, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) return null;
    return stamp;
  };
  const out: YirLink[] = [];
  const verseLinks = (
    await ctx.db
      .query("verseLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((l) => inRange(l._creationTime, widened));
  for (const l of verseLinks) {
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
        source: "link",
        localDate: stamp.localDate,
        timeZone: stamp.timeZone,
      });
    }
  }
  // An @ link inside a note joins the note's anchor verse to the linked verse.
  const inline = (
    await ctx.db
      .query("noteInlineVerseLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((l) => inRange(l._creationTime, widened));
  const anchors = new Map<string, Promise<YirRef[]>>();
  for (const l of inline) {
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
      source: "inline",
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
): Promise<{ highlights: YirHighlight[]; hearts: YirHeart[] }> {
  const loadRef = refLoader(ctx, userId);
  const widened = widenCreatedAtRange(bound.range);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  // `by_userId_book_chapter` with only the userId prefix reads every highlight.
  const highlights: YirHighlight[] = [];
  for (const h of await ctx.db
    .query("highlights")
    .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
    .collect()) {
    if (!inRange(h.createdAt, widened)) continue;
    const stamp = withStamp(h, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    highlights.push({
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
  const heartRows = await ctx.db
    .query("savedVerses")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", userId)
        .gte("createdAt", widened.start)
        .lt("createdAt", widened.end),
    )
    .collect();
  const hearts: YirHeart[] = [];
  for (const h of heartRows) {
    const stamp = withStamp(h, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    const ref = await loadRef(h.verseRefId);
    if (ref) {
      hearts.push({
        ref,
        createdAt: h.createdAt,
        localDate: stamp.localDate,
        timeZone: stamp.timeZone,
      });
    }
  }
  return { highlights, hearts };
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

function tryStamp<
  T extends { createdAt: number; localDate?: string; timeZone?: string },
>(row: T, legacyZone: string | undefined, viewerZone: string) {
  const stamp = withStamp(row, legacyZone, viewerZone);
  return {
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
  };
}

export async function loadYearMemory(
  ctx: QueryCtx,
  userId: Id<"users">,
  bound: YearBound,
): Promise<{ verses: YirVerseMemory[]; passages: YirPassage[] }> {
  const loadRef = refLoader(ctx, userId);
  const widened = widenCreatedAtRange(bound.range);
  const fallback = await stampFallbackZone(ctx, userId, bound.viewerZone);
  const legacyZone = fallback === bound.viewerZone ? undefined : fallback;
  const rows = await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_inMemory", (q) =>
      q.eq("userId", userId).eq("inMemory", true),
    )
    .collect();
  const reviews = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", userId)
        .gte("createdAt", widened.start)
        .lt("createdAt", widened.end),
    )
    .collect();
  const byVerse = new Map<string, Doc<"verseMemoryReviews">[]>();
  for (const r of reviews) {
    if (r.holdSchedule) continue;
    const stamp = tryStamp(r, legacyZone, bound.viewerZone);
    if (!localDateInYear(stamp.localDate, bound.year)) continue;
    const list = byVerse.get(r.verseMemoryId) ?? [];
    list.push(r);
    byVerse.set(r.verseMemoryId, list);
  }
  const verses: YirVerseMemory[] = [];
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
    verses.push({
      id: vm._id,
      ref,
      status: vm.status,
      learnStage: vm.learnStage,
      intervalDays: vm.intervalDays,
      lapses: vm.lapses,
      createdAt: vm.createdAt,
      ...(vm.startedOverAt !== undefined
        ? { startedOverAt: vm.startedOverAt }
        : {}),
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
      tries,
    });
  }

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
  const passages: YirPassage[] = [];
  for (const p of passageRows) {
    const pack = await ctx.db.get(p.packId);
    if (!pack || pack.userId !== userId) continue;
    const since = p.startedOverAt ?? 0;
    const tries = passageReviews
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
    const firstReview = tries.find((t) => t.kind === "review")?.t;
    const memorizedAt =
      p.status === "building"
        ? undefined
        : (p.celebrationPendingAt ?? p.celebratedAt ?? firstReview);
    passages.push({
      id: p._id,
      name: pack.name,
      status: p.status,
      pieces: p.pieces.map((x) => ({
        book: x.book,
        chapter: x.chapter,
        startVerse: x.startVerse,
        endVerse: x.endVerse,
      })),
      intervalDays: p.intervalDays,
      createdAt: p.createdAt,
      ...(memorizedAt !== undefined && memorizedAt >= since
        ? { memorizedAt }
        : {}),
      tries,
    });
  }
  return { verses, passages };
}

function addActivityYear(
  years: Set<number>,
  localDate: string,
  maxYear: number,
) {
  const year = Number(localDate.slice(0, 4));
  if (Number.isInteger(year) && year <= maxYear) years.add(year);
}

/**
 * Years `<= maxYear` with anything `isEmptyYear` would count: a note, a
 * verse / @ link, a highlight, a heart, or a counted Memory try. Skips note
 * bodies and ESV text.
 */
export async function loadAvailableYears(
  ctx: QueryCtx,
  userId: Id<"users">,
  opts: { viewerZone: string; maxYear: number },
): Promise<number[]> {
  const years = new Set<number>();
  const fallback = await stampFallbackZone(ctx, userId, opts.viewerZone);
  const legacyZone = fallback === opts.viewerZone ? undefined : fallback;
  const add = (row: {
    createdAt: number;
    localDate?: string;
    timeZone?: string;
  }) => {
    addActivityYear(
      years,
      withStamp(row, legacyZone, opts.viewerZone).localDate,
      opts.maxYear,
    );
  };

  for (const n of await ctx.db
    .query("notes")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    add(n);
  }

  const loadRef = refLoader(ctx, userId);
  for (const l of await ctx.db
    .query("verseLinks")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    const [a, b] = await Promise.all([
      loadRef(l.verseRefId1),
      loadRef(l.verseRefId2),
    ]);
    if (!a || !b) continue;
    if (bookIndex(a.book) < 0 || bookIndex(b.book) < 0) continue;
    add({ createdAt: l._creationTime });
  }

  const anchors = new Map<string, Promise<YirRef[]>>();
  for (const l of await ctx.db
    .query("noteInlineVerseLinks")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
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
    if (bookIndex(a.book) < 0 || bookIndex(to.book) < 0) continue;
    add({ createdAt: l._creationTime });
  }

  for (const h of await ctx.db
    .query("highlights")
    .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
    .collect()) {
    add(h);
  }

  for (const h of await ctx.db
    .query("savedVerses")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    if (!(await loadRef(h.verseRefId))) continue;
    add(h);
  }

  const sinceByVerse = new Map<string, number>();
  for (const vm of await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_inMemory", (q) =>
      q.eq("userId", userId).eq("inMemory", true),
    )
    .collect()) {
    sinceByVerse.set(vm._id, vm.startedOverAt ?? 0);
  }
  for (const r of await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect()) {
    if (r.holdSchedule) continue;
    const since = sinceByVerse.get(r.verseMemoryId);
    if (since === undefined || r.createdAt < since) continue;
    add(r);
  }

  const sinceByPassage = new Map<string, number>();
  for (const p of await ctx.db
    .query("passageMemory")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    sinceByPassage.set(p._id, p.startedOverAt ?? 0);
  }
  for (const r of await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect()) {
    const since = sinceByPassage.get(r.passageMemoryId);
    if (since === undefined || r.createdAt < since) continue;
    add(r);
  }

  return [...years].sort((a, b) => b - a);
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
