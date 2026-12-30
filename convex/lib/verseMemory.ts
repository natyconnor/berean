import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { VerseSpan } from "../../src/lib/hearted-verse-coverage";

type MemoryStatus = Doc<"verseMemory">["status"];

/**
 * Look up the single `verseMemory` row for a (user, verse) pair, if any.
 *
 * There is at most one row per pair (enforced by convention via the
 * `by_userId_verseRefId` index and `memorizeSpan`).
 */
export async function findVerseMemory(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
): Promise<Doc<"verseMemory"> | null> {
  return await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_verseRefId", (q) =>
      q.eq("userId", userId).eq("verseRefId", verseRefId),
    )
    .unique();
}

/**
 * The user's in-Memory `verseMemory` rows, keyed by verse ref.
 *
 * Pack and library joins load this once instead of `findVerseMemory` per row.
 * Rows that were never backfilled (`inMemory` unset) are not in Memory.
 */
export async function loadInMemoryVerseMemoryByRef(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<Map<Id<"verseRefs">, Doc<"verseMemory">>> {
  const memories = await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_inMemory", (q) =>
      q.eq("userId", userId).eq("inMemory", true),
    )
    .collect();
  return new Map(memories.map((row) => [row.verseRefId, row]));
}

/**
 * The user's in-Memory rows in these statuses with `dueAt <= until`, soonest
 * first. `limit` applies to each status on its own, so many rows in one status
 * can't hide another's. Up next (`new`) rows carry a `dueAt` too: leave `new`
 * out rather than filtering it from a mixed scan.
 */
export async function loadDueVerseMemory(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  statuses: readonly MemoryStatus[],
  until: number,
  limit: number,
): Promise<Doc<"verseMemory">[]> {
  const byStatus = await Promise.all(
    statuses.map((status) =>
      ctx.db
        .query("verseMemory")
        .withIndex("by_userId_inMemory_status_dueAt", (q) =>
          q
            .eq("userId", userId)
            .eq("inMemory", true)
            .eq("status", status)
            .lte("dueAt", until),
        )
        .order("asc")
        .take(limit),
    ),
  );
  return byStatus.flat().sort((a, b) => a.dueAt - b.dueAt);
}

/** True when the user chose to memorize this verse. */
export function isInMemory(row: Pick<Doc<"verseMemory">, "inMemory">): boolean {
  return row.inMemory === true;
}

/** Canonical heart check: a `savedVerses` row must exist. */
export async function findSavedVerse(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
): Promise<Doc<"savedVerses"> | null> {
  return await ctx.db
    .query("savedVerses")
    .withIndex("by_userId_verseRefId", (q) =>
      q.eq("userId", userId).eq("verseRefId", verseRefId),
    )
    .unique();
}

/** The in-Memory row for a verse; throws when the verse is not in Memory. */
export async function requireInMemory(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
): Promise<Doc<"verseMemory">> {
  const memory = await findVerseMemory(ctx, userId, verseRefId);
  if (!memory || !isInMemory(memory)) {
    throw new ConvexError("Start memorizing this verse first.");
  }
  return memory;
}

/** In-Memory verse items in one chapter, as spans for heart coverage checks. */
export async function loadChapterInMemoryItems(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  book: string,
  chapter: number,
): Promise<Array<VerseSpan & { verseRefId: Id<"verseRefs"> }>> {
  const refs = await ctx.db
    .query("verseRefs")
    .withIndex("by_userId_book_chapter", (q) =>
      q.eq("userId", userId).eq("book", book).eq("chapter", chapter),
    )
    .collect();
  const memories = await Promise.all(
    refs.map((ref) => findVerseMemory(ctx, userId, ref._id)),
  );

  const items: Array<VerseSpan & { verseRefId: Id<"verseRefs"> }> = [];
  refs.forEach((ref, index) => {
    const memory = memories[index];
    if (!memory || !isInMemory(memory)) return;
    items.push({
      verseRefId: ref._id,
      book: ref.book,
      chapter: ref.chapter,
      startVerse: ref.startVerse,
      endVerse: ref.endVerse,
    });
  });
  return items;
}

const EMPTY_STATS = {
  new: 0,
  learning: 0,
  reviewing: 0,
  mastered: 0,
  total: 0,
} as const;

async function getOrCreateUserMemoryStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
): Promise<Doc<"userMemoryStats">> {
  const existing = await ctx.db
    .query("userMemoryStats")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  if (existing) return existing;

  const id = await ctx.db.insert("userMemoryStats", {
    userId,
    ...EMPTY_STATS,
    updatedAt: now,
  });
  const created = await ctx.db.get(id);
  if (!created) throw new Error("Failed to create user memory stats");
  return created;
}

/**
 * Adjust denormalized status counts when an in-Memory verse changes status or
 * enters/leaves Memory. Pass `null` for from/to when adding/removing from
 * totals. Private: write rows with {@link insertVerseMemory} and
 * {@link patchVerseMemory}, which call it.
 */
async function adjustUserMemoryStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
  from: MemoryStatus | null,
  to: MemoryStatus | null,
): Promise<void> {
  if (from === to) return;

  const stats = await getOrCreateUserMemoryStats(ctx, userId, now);
  const next = {
    new: stats.new,
    learning: stats.learning,
    reviewing: stats.reviewing,
    mastered: stats.mastered,
    total: stats.total,
  };

  if (from !== null) {
    next[from] = Math.max(0, next[from] - 1);
    next.total = Math.max(0, next.total - 1);
  }
  if (to !== null) {
    next[to] += 1;
    next.total += 1;
  }

  await ctx.db.patch(stats._id, { ...next, updatedAt: now });
}

type VerseMemoryRow = Omit<Doc<"verseMemory">, "_id" | "_creationTime">;

/** Which stats count a row belongs to: its status, or none outside Memory. */
function statsBucket(
  row: Pick<VerseMemoryRow, "inMemory" | "status">,
): MemoryStatus | null {
  return isInMemory(row) ? row.status : null;
}

/** Insert a `verseMemory` row and count it when it is in Memory. */
export async function insertVerseMemory(
  ctx: MutationCtx,
  row: VerseMemoryRow,
  now: number,
): Promise<Id<"verseMemory">> {
  const id = await ctx.db.insert("verseMemory", row);
  await adjustUserMemoryStats(ctx, row.userId, now, null, statsBucket(row));
  return id;
}

/**
 * Change a `verseMemory` row's schedule or membership and keep
 * `userMemoryStats` in step. The stats move only when the verse enters or
 * leaves Memory, or changes status while in it. `memory` must be the row as
 * stored now: the counts move from its status.
 */
export async function patchVerseMemory(
  ctx: MutationCtx,
  memory: Doc<"verseMemory">,
  patch: Partial<Omit<VerseMemoryRow, "userId" | "verseRefId">>,
  now: number,
): Promise<void> {
  await ctx.db.patch(memory._id, patch);
  await adjustUserMemoryStats(
    ctx,
    memory.userId,
    now,
    statsBucket(memory),
    statsBucket({ ...memory, ...patch }),
  );
}

/** Delete the verse's held miss, if any, without counting it. */
export async function deleteHeldForVerse(
  ctx: MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
): Promise<void> {
  const held = await ctx.db
    .query("heldVerseAttempts")
    .withIndex("by_userId_verseRefId", (q) =>
      q.eq("userId", userId).eq("verseRefId", verseRefId),
    )
    .unique();
  if (held) await ctx.db.delete(held._id);
}

/**
 * Take a verse out of Memory. Its schedule, review history, heart, and pack
 * rows are kept, so memorizing it again resumes where it left off. A held miss
 * is dropped, not counted. No-op when the verse is not in Memory.
 */
export async function stopMemorizingVerse(
  ctx: MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
  now: number,
): Promise<void> {
  const memory = await findVerseMemory(ctx, userId, verseRefId);
  if (!memory || !isInMemory(memory)) return;

  await deleteHeldForVerse(ctx, userId, verseRefId);
  await patchVerseMemory(ctx, memory, { inMemory: false }, now);
}
