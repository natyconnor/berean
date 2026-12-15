import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type {
  YirHeart,
  YirHighlight,
  YirLink,
  YirNote,
  YirPassage,
  YirRef,
  YirVerseMemory,
} from "../../src/lib/year-in-review/types";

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
  range: Range,
): Promise<YirNote[]> {
  const loadRef = refLoader(ctx, userId);
  const notes = (
    await ctx.db
      .query("notes")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((n) => inRange(n.createdAt, range));
  return await Promise.all(
    notes.map(async (n) => ({
      id: n._id,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      text: n.content,
      refs: await noteAnchors(ctx, userId, n._id, loadRef),
    })),
  );
}

export async function loadYearLinks(
  ctx: QueryCtx,
  userId: Id<"users">,
  range: Range,
): Promise<YirLink[]> {
  const loadRef = refLoader(ctx, userId);
  const out: YirLink[] = [];
  const verseLinks = (
    await ctx.db
      .query("verseLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((l) => inRange(l._creationTime, range));
  for (const l of verseLinks) {
    const [a, b] = await Promise.all([
      loadRef(l.verseRefId1),
      loadRef(l.verseRefId2),
    ]);
    if (a && b) {
      out.push({ id: l._id, a, b, createdAt: l._creationTime, source: "link" });
    }
  }
  // An @ link inside a note joins the note's anchor verse to the linked verse.
  const inline = (
    await ctx.db
      .query("noteInlineVerseLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()
  ).filter((l) => inRange(l._creationTime, range));
  const anchors = new Map<string, Promise<YirRef[]>>();
  for (const l of inline) {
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
    });
  }
  return out;
}

export async function loadYearHighlights(
  ctx: QueryCtx,
  userId: Id<"users">,
  range: Range,
): Promise<{ highlights: YirHighlight[]; hearts: YirHeart[] }> {
  const loadRef = refLoader(ctx, userId);
  // `by_userId_book_chapter` with only the userId prefix reads every highlight.
  const highlights = (
    await ctx.db
      .query("highlights")
      .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
      .collect()
  )
    .filter((h) => inRange(h.createdAt, range))
    .map((h) => ({
      id: h._id,
      book: h.book,
      chapter: h.chapter,
      verse: h.verse,
      startOffset: h.startOffset,
      endOffset: h.endOffset,
      color: h.color,
      createdAt: h.createdAt,
    }));
  const heartRows = await ctx.db
    .query("savedVerses")
    .withIndex("by_userId_createdAt", (q) =>
      q
        .eq("userId", userId)
        .gte("createdAt", range.start)
        .lt("createdAt", range.end),
    )
    .collect();
  const hearts: YirHeart[] = [];
  for (const h of heartRows) {
    const ref = await loadRef(h.verseRefId);
    if (ref) hearts.push({ ref, createdAt: h.createdAt });
  }
  return { highlights, hearts };
}

async function verseBeforeYear(
  ctx: QueryCtx,
  vm: Doc<"verseMemory">,
  range: Range,
): Promise<{ firstReview?: number; lastTry?: number }> {
  const from = vm.startedOverAt ?? 0;
  if (from >= range.start) return {};
  const before = () =>
    ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_verseMemoryId_createdAt", (q) =>
        q
          .eq("verseMemoryId", vm._id)
          .gte("createdAt", from)
          .lt("createdAt", range.start),
      );
  const [last, firstReview] = await Promise.all([
    before()
      .order("desc")
      .filter((q) => q.neq(q.field("holdSchedule"), true))
      .first(),
    before()
      .filter((q) =>
        q.and(
          q.eq(q.field("mode"), "review"),
          q.neq(q.field("holdSchedule"), true),
        ),
      )
      .first(),
  ]);
  return {
    ...(firstReview ? { firstReview: firstReview.createdAt } : {}),
    ...(last ? { lastTry: last.createdAt } : {}),
  };
}

export async function loadYearMemory(
  ctx: QueryCtx,
  userId: Id<"users">,
  range: Range,
): Promise<{ verses: YirVerseMemory[]; passages: YirPassage[] }> {
  const loadRef = refLoader(ctx, userId);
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
        .gte("createdAt", range.start)
        .lt("createdAt", range.end),
    )
    .collect();
  const byVerse = new Map<string, Doc<"verseMemoryReviews">[]>();
  for (const r of reviews) {
    // Refresher First letters holds don't count as tries.
    if (r.holdSchedule) continue;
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
      .map((r) => ({
        t: r.createdAt,
        mode: r.mode,
        accuracy: r.accuracy,
        stage: r.stage,
        ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
      }));
    const before = await verseBeforeYear(ctx, vm, range);
    if (tries.length === 0 && vm.createdAt >= range.end) continue;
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
      ...(before.firstReview !== undefined
        ? { firstReviewBeforeYearAt: before.firstReview }
        : {}),
      ...(before.lastTry !== undefined
        ? { lastTryBeforeYearAt: before.lastTry }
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
        .gte("createdAt", range.start)
        .lt("createdAt", range.end),
    )
    .collect();
  const passages: YirPassage[] = [];
  for (const p of passageRows) {
    const pack = await ctx.db.get(p.packId);
    if (!pack || pack.userId !== userId) continue;
    const since = p.startedOverAt ?? 0;
    const tries = passageReviews
      .filter((r) => r.passageMemoryId === p._id && r.createdAt >= since)
      .map((r) => ({
        t: r.createdAt,
        kind: r.kind,
        accuracy: r.accuracy,
        ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}),
      }));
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
