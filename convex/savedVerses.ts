import { query, mutation, type QueryCtx } from "./_generated/server";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { findOrCreateVerseRefId, findVerseRefId } from "./lib/verseRefs";
import {
  heartSpanIfAbsent,
  loadUserHeartSpans,
  unheartByVerseRefId,
} from "./lib/savedVerses";
import {
  loadActivePassageHearts,
  loadNotMemorizingHearts,
  toHeartListItem,
  type HeartListItem,
} from "./lib/heartList";
import {
  NOT_MEMORIZING_MAX_LIMIT,
  NOT_MEMORIZING_SCAN_CAP,
} from "../src/lib/heart-list";
import {
  findSavedVerse,
  findVerseMemory,
  loadChapterInMemoryItems,
  loadInMemoryVerseMemoryByRef,
} from "./lib/verseMemory";
import { loadPassageHeartInfo } from "./lib/passageMemory";
import { passageHeartInfoValidator } from "./lib/passageValues";
import { getVerseRefBoundsErrorMessage } from "../shared/verse-ref-validation";
import {
  exactSpanMatch,
  HEART_MANY_CHUNK,
  overlappingSpans,
  spansLosingCoverage,
  type VerseSpan,
} from "../src/lib/hearted-verse-coverage";

/**
 * The verse's memory schedule, when a `verseMemory` row exists. Included so
 * the reader can decorate the heart with a mastery ring (see
 * `masteryRingFraction`) without a per-verse follow-up query — the join happens
 * inside this single per-chapter query. `inMemory` says whether the user is
 * memorizing it; the schedule of a stopped verse is kept for resuming.
 */
const savedMemoryValidator = v.object({
  status: v.union(
    v.literal("new"),
    v.literal("learning"),
    v.literal("reviewing"),
    v.literal("mastered"),
  ),
  learnStage: v.number(),
  stageReps: v.optional(v.number()),
  ease: v.optional(v.number()),
  intervalDays: v.number(),
  dueAt: v.number(),
  lastReviewedAt: v.optional(v.number()),
  inMemory: v.boolean(),
});

const savedVerseRefItem = v.object({
  _id: v.id("savedVerses"),
  verseRefId: v.id("verseRefs"),
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
  createdAt: v.number(),
});

const savedVerseListItem = v.object({
  _id: v.id("savedVerses"),
  verseRefId: v.id("verseRefs"),
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
  createdAt: v.number(),
  memory: v.optional(savedMemoryValidator),
});

/**
 * A reader heart. `stopsMemorizing` is true when unhearting it would stop
 * memorizing something (its passage, or an in-Memory verse no other heart
 * covers). `passageMemoryId` is set on an active passage's heart, and
 * `passage` carries that passage's title and progress for this chapter.
 */
const chapterSavedVerseItem = v.object({
  ...savedVerseListItem.fields,
  stopsMemorizing: v.boolean(),
  passageMemoryId: v.optional(v.id("passageMemory")),
  passage: v.optional(passageHeartInfoValidator),
});

type SavedVerseRefItem = {
  _id: Id<"savedVerses">;
  verseRefId: Id<"verseRefs">;
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  createdAt: number;
};

type SavedVerseListItem = SavedVerseRefItem & {
  memory?: {
    status: Doc<"verseMemory">["status"];
    learnStage: number;
    stageReps?: number;
    ease?: number;
    intervalDays: number;
    dueAt: number;
    lastReviewedAt?: number;
    inMemory: boolean;
  };
};

async function toRefItem(
  ctx: QueryCtx,
  row: Doc<"savedVerses">,
  userId: Id<"users">,
): Promise<SavedVerseRefItem | null> {
  const ref = await ctx.db.get(row.verseRefId);
  if (!ref || ref.userId !== userId) {
    return null;
  }
  return {
    _id: row._id,
    verseRefId: row.verseRefId,
    book: ref.book,
    chapter: ref.chapter,
    startVerse: ref.startVerse,
    endVerse: ref.endVerse,
    createdAt: row.createdAt,
  };
}

function listItemMemory(
  memory: Doc<"verseMemory">,
): SavedVerseListItem["memory"] {
  return {
    status: memory.status,
    learnStage: memory.learnStage,
    stageReps: memory.stageReps,
    ease: memory.ease,
    intervalDays: memory.intervalDays,
    dueAt: memory.dueAt,
    lastReviewedAt: memory.lastReviewedAt,
    inMemory: memory.inMemory === true,
  };
}

async function toListItem(
  ctx: QueryCtx,
  row: Doc<"savedVerses">,
  userId: Id<"users">,
  memory?: Doc<"verseMemory"> | null,
): Promise<SavedVerseListItem | null> {
  const item = await toRefItem(ctx, row, userId);
  if (!item) {
    return null;
  }
  const joined =
    memory !== undefined
      ? memory
      : await findVerseMemory(ctx, userId, row.verseRefId);
  return {
    ...item,
    memory: joined ? listItemMemory(joined) : undefined,
  };
}

function compactItems<T>(items: ReadonlyArray<T | null>): T[] {
  return items.filter((item): item is T => item !== null);
}

async function toListItems(
  ctx: QueryCtx,
  rows: Doc<"savedVerses">[],
  userId: Id<"users">,
): Promise<SavedVerseListItem[]> {
  const memoryByRef = await loadInMemoryVerseMemoryByRef(ctx, userId);
  const items = await Promise.all(
    rows.map(async (row) => {
      const memory =
        memoryByRef.get(row.verseRefId) ??
        (await findVerseMemory(ctx, userId, row.verseRefId));
      return await toListItem(ctx, row, userId, memory);
    }),
  );
  return compactItems(items);
}

async function loadHeartedRowsNewestFirst(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"savedVerses">[]> {
  const rows = await ctx.db
    .query("savedVerses")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect();
  rows.sort((a, b) => b.createdAt - a.createdAt);
  return rows;
}

export const listForChapter = query({
  args: { book: v.string(), chapter: v.number() },
  returns: v.array(chapterSavedVerseItem),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return [];
    }

    const rows = await ctx.db
      .query("savedVerses")
      .withIndex("by_userId_book_chapter", (q) =>
        q
          .eq("userId", userId)
          .eq("book", args.book)
          .eq("chapter", args.chapter),
      )
      .collect();

    const [loaded, inMemoryItems] = await Promise.all([
      Promise.all(rows.map((row) => toListItem(ctx, row, userId))),
      loadChapterInMemoryItems(ctx, userId, args.book, args.chapter),
    ]);
    const entries = rows.flatMap((row, index) => {
      const item = loaded[index];
      return item ? [{ row, item }] : [];
    });
    const hearts: VerseSpan[] = entries.map(({ item }) => item);

    return await Promise.all(
      entries.map(async ({ row, item }, index) => {
        const passage =
          row.passageMemoryId !== undefined
            ? await ctx.db.get(row.passageMemoryId)
            : null;
        const activePassage =
          passage && passage.userId === userId ? passage : null;
        const passageInfo = activePassage
          ? await loadPassageHeartInfo(
              ctx,
              userId,
              activePassage,
              args.book,
              args.chapter,
            )
          : null;
        const others = hearts.filter((_, other) => other !== index);
        const stopsMemorizing =
          activePassage !== null ||
          spansLosingCoverage([item], others, inMemoryItems).length > 0;
        return {
          ...item,
          stopsMemorizing,
          ...(activePassage ? { passageMemoryId: activePassage._id } : {}),
          ...(passageInfo ? { passage: passageInfo } : {}),
        };
      }),
    );
  },
});

/**
 * Hearted verse ids and refs only — no `verseMemory` join.
 *
 * Recording an attempt patches `verseMemory`. Subscribing to {@link listAll}
 * would re-run this whole collect after every save. Session recorders should
 * pass `verseRefId` on the card and use this query only as a fallback.
 */
export const listRecordingIds = query({
  args: {},
  returns: v.array(savedVerseRefItem),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return [];
    }

    const rows = await loadHeartedRowsNewestFirst(ctx, userId);
    return compactItems(
      await Promise.all(rows.map((row) => toRefItem(ctx, row, userId))),
    );
  },
});

/**
 * Every heart with its memory join (hearted verse pickers). A `verseMemory`
 * patch invalidates this query — do not subscribe during Learn / Practice /
 * Review recording. Memory sessions read `verseMemory.listInMemory`.
 */
export const listAll = query({
  args: {},
  returns: v.array(savedVerseListItem),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return [];
    }

    const rows = await loadHeartedRowsNewestFirst(ctx, userId);
    return await toListItems(ctx, rows, userId);
  },
});

/**
 * One hearted row with its memory join, for a single exact span. Memory
 * sessions read `verseMemory.getInMemory` instead.
 */
export const getHearted = query({
  args: {
    book: v.string(),
    chapter: v.number(),
    startVerse: v.number(),
    endVerse: v.number(),
  },
  returns: v.union(savedVerseListItem, v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return null;
    }

    const verseRefId = await findVerseRefId(ctx, userId, args);
    if (!verseRefId) {
      return null;
    }

    const saved = await findSavedVerse(ctx, userId, verseRefId);
    if (!saved) {
      return null;
    }

    return await toListItem(ctx, saved, userId);
  },
});

/** See `HeartListItem` in `convex/lib/heartList.ts`. */
const heartListItem = v.object({
  savedVerseId: v.id("savedVerses"),
  verseRefId: v.id("verseRefs"),
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
  createdAt: v.number(),
  inMemory: v.boolean(),
  upNext: v.optional(v.literal(true)),
  passage: v.optional(v.object({ packId: v.id("packs"), title: v.string() })),
});

const emptyHeartPage = {
  page: [] as HeartListItem[],
  isDone: true,
  continueCursor: "",
};

/**
 * Every heart, newest first (Go to passage → Hearted). A memorized passage is
 * one item at its newest row, so a page can hold fewer items than requested.
 */
export const listHearted = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({
    page: v.array(heartListItem),
    isDone: v.boolean(),
    continueCursor: v.string(),
    splitCursor: v.optional(v.union(v.string(), v.null())),
    pageStatus: v.optional(
      v.union(
        v.literal("SplitRecommended"),
        v.literal("SplitRequired"),
        v.null(),
      ),
    ),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return emptyHeartPage;
    }

    const paginated = await ctx.db
      .query("savedVerses")
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
      .order("desc")
      .paginate(args.paginationOpts);
    if (paginated.page.length === 0) {
      return { ...paginated, page: [] };
    }

    const passages = await loadActivePassageHearts(ctx, userId);
    const items = await Promise.all(
      paginated.page.map((row) => toHeartListItem(ctx, userId, row, passages)),
    );
    return { ...paginated, page: compactItems(items) };
  },
});

/**
 * Up to `limit` (1–30) hearts the user is not memorizing, newest first, for
 * Today's "From your hearts". Leaves out passage hearts, verses in Memory, and
 * hearts inside an active passage. Reads at most 500 heart rows.
 */
export const listNotMemorizing = query({
  args: { limit: v.number() },
  returns: v.array(heartListItem),
  handler: async (ctx, args) => {
    if (
      !Number.isInteger(args.limit) ||
      args.limit < 1 ||
      args.limit > NOT_MEMORIZING_MAX_LIMIT
    ) {
      throw new Error(
        `limit must be a whole number from 1 to ${NOT_MEMORIZING_MAX_LIMIT}`,
      );
    }
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) {
      return [];
    }
    return await loadNotMemorizingHearts(
      ctx,
      userId,
      args.limit,
      NOT_MEMORIZING_SCAN_CAP,
    );
  },
});

export const toggle = mutation({
  args: {
    book: v.string(),
    chapter: v.number(),
    startVerse: v.number(),
    endVerse: v.number(),
  },
  returns: v.union(v.literal("added"), v.literal("removed")),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    const boundsError = getVerseRefBoundsErrorMessage({
      book: args.book,
      chapter: args.chapter,
      startVerse: args.startVerse,
      endVerse: args.endVerse,
    });
    if (boundsError) {
      throw new ConvexError(boundsError);
    }

    const span = {
      book: args.book,
      chapter: args.chapter,
      startVerse: args.startVerse,
      endVerse: args.endVerse,
    };
    const verseRefId = await findOrCreateVerseRefId(ctx, userId, span);
    const existing = await findSavedVerse(ctx, userId, verseRefId);

    if (existing) {
      // Also stops memorizing anything this heart alone covered.
      await unheartByVerseRefId(ctx, userId, verseRefId, Date.now());
      return "removed" as const;
    }

    // Hearting only saves; it never starts memorizing.
    await heartSpanIfAbsent(ctx, userId, span, Date.now());
    return "added" as const;
  },
});

const heartManySpan = v.object({
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
});

export const heartMany = mutation({
  args: {
    spans: v.array(heartManySpan),
    now: v.number(),
  },
  returns: v.object({
    added: v.number(),
    skippedExact: v.number(),
    skippedOverlap: v.number(),
    skippedInvalid: v.number(),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    if (args.spans.length > HEART_MANY_CHUNK) {
      throw new Error(
        `heartMany accepts at most ${HEART_MANY_CHUNK} spans per call.`,
      );
    }

    if (args.spans.length === 0) {
      return {
        added: 0,
        skippedExact: 0,
        skippedOverlap: 0,
        skippedInvalid: 0,
      };
    }

    const userHearts = await loadUserHeartSpans(ctx, userId);
    const now = Date.now();
    let added = 0;
    let skippedExact = 0;
    let skippedOverlap = 0;
    let skippedInvalid = 0;

    for (const span of args.spans) {
      const boundsError = getVerseRefBoundsErrorMessage(span);
      if (boundsError) {
        skippedInvalid += 1;
        continue;
      }

      if (exactSpanMatch(span, userHearts)) {
        skippedExact += 1;
        continue;
      }

      if (overlappingSpans(span, userHearts).length > 0) {
        skippedOverlap += 1;
        continue;
      }

      const result = await heartSpanIfAbsent(ctx, userId, span, now);
      if (result === "exists") {
        skippedExact += 1;
        continue;
      }

      userHearts.push(span);
      added += 1;
    }

    return { added, skippedExact, skippedOverlap, skippedInvalid };
  },
});
