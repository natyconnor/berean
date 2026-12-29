import type { FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { HELD_ATTEMPT_BACKSTOP_MS } from "../../src/lib/held-verse-attempt";
import {
  isDueForReview,
  LEARN_PROGRESS_ACCURACY,
  planVerseAttemptSchedule,
} from "../../src/lib/memory-scheduler";
import {
  shakyAfterUnhintedTry,
  type PassageVerseScore,
} from "../../src/lib/passage-shaky";
import { scheduleFromPassageView } from "../../src/lib/passage-view-schedule";
import type { PassageView } from "./passageValues";
import {
  insertPassageReview,
  patchPassageMemory,
  toPassageView,
  withNormalizedPieces,
} from "./passageMemory";
import {
  isRetryOfClientNow,
  stampFor,
  stampFromHeld,
  type DayStamp,
  type StampArgs,
} from "./dayStamp";

/**
 * A due Memorized passage's held first-try miss, like S5's
 * `heldVerseAttempts`: nothing counts until Continue, leaving, the next load,
 * or the backstop applies it, or a finished From memory try replaces it.
 */

const LEFTOVER_HELD_CAP = 50;

export type PassageReviewInput = {
  quality: Doc<"passageReviews">["quality"];
  accuracy: number;
  now: number;
  tzOffsetMinutes: number;
  timeZone?: string;
  durationMs?: number;
  verseScores?: PassageVerseScore[];
  refresherUsed?: boolean;
  heldMissAccuracy?: number;
  doneAt?: number;
  deviceId?: string;
  stamp?: DayStamp;
  clientNow?: number;
};

/**
 * Count one whole-passage review try. A Memorized passage moves its one
 * schedule by the overall score and updates shaky verses. A repeat with the
 * same client `now` is a retried save and changes nothing.
 */
export async function commitPassageReview(
  ctx: MutationCtx,
  row: Doc<"passageMemory">,
  args: PassageReviewInput,
): Promise<Doc<"passageMemory">> {
  const retryKey = args.clientNow ?? args.now;
  const recent = await ctx.db
    .query("passageReviews")
    .withIndex("by_packId", (q) => q.eq("packId", row.packId))
    .collect();
  if (
    recent.some(
      (log) =>
        log.passageMemoryId === row._id &&
        log.kind === "review" &&
        isRetryOfClientNow(log, retryKey),
    )
  ) {
    return row;
  }

  await insertPassageReview(ctx, {
    userId: row.userId,
    packId: row.packId,
    passageMemoryId: row._id,
    kind: "review",
    quality: args.quality,
    accuracy: args.accuracy,
    now: args.now,
    timeZone: args.timeZone,
    durationMs: args.durationMs,
    doneAt: args.doneAt,
    deviceId: args.deviceId,
    stamp: args.stamp,
    clientNow: args.clientNow,
  });

  if (row.status !== "reviewing" && row.status !== "mastered") {
    return await patchPassageMemory(ctx, row._id, {
      pieces: row.pieces,
      lastSessionAt: args.now,
      updatedAt: args.now,
    });
  }

  const schedule = scheduleFromPassageView(row);
  const { next: scheduled } = planVerseAttemptSchedule(schedule, {
    quality: args.quality,
    accuracy: args.accuracy,
    mode: "review",
    now: args.now,
    tzOffsetMinutes: args.tzOffsetMinutes,
    timeZone: args.timeZone,
    item: "passage",
    refresherUsed: args.refresherUsed,
    heldMissAccuracy: args.heldMissAccuracy,
  });
  return await patchPassageMemory(ctx, row._id, {
    pieces: row.pieces,
    ...(args.verseScores
      ? {
          shakyVerses: shakyAfterUnhintedTry(
            row.shakyVerses ?? [],
            args.verseScores,
            isDueForReview(schedule, args.now),
          ),
        }
      : {}),
    status: scheduled.status === "mastered" ? "mastered" : "reviewing",
    ease: scheduled.ease,
    intervalDays: scheduled.intervalDays,
    dueAt: scheduled.dueAt,
    consecutiveCorrect: scheduled.consecutiveCorrect,
    lapses: scheduled.lapses,
    stageReps: scheduled.stageReps,
    earlyReviewApplied: scheduled.earlyReviewApplied,
    lastSessionAt: args.now,
    updatedAt: args.now,
  });
}

function canHoldPassageMiss(
  row: Doc<"passageMemory">,
  accuracy: number,
  now: number,
): boolean {
  return (
    (row.status === "reviewing" || row.status === "mastered") &&
    row.dueAt <= now &&
    accuracy < LEARN_PROGRESS_ACCURACY
  );
}

type HeldBackstop = FunctionReference<
  "mutation",
  "internal",
  { heldId: Id<"heldPassageAttempts"> },
  null
>;

/**
 * Store a due passage's first unhinted miss without counting it, replacing
 * any earlier hold, and schedule the one-shot backstop.
 */
export async function holdPassageMiss(
  ctx: MutationCtx,
  row: Doc<"passageMemory">,
  held: Omit<
    Doc<"heldPassageAttempts">,
    "_id" | "_creationTime" | "userId" | "packId" | "passageMemoryId"
  > &
    StampArgs & { stamp?: DayStamp },
  backstop: HeldBackstop,
): Promise<Id<"heldPassageAttempts">> {
  if (!canHoldPassageMiss(row, held.accuracy, held.attemptedAt)) {
    throw new ConvexError("This try cannot be held.");
  }
  await deleteHeldForPassage(ctx, row._id);
  const stamp =
    held.stamp ??
    (await stampFor(ctx, row.userId, {
      timeZone: held.timeZone,
      doneAt: held.doneAt,
      deviceId: held.deviceId,
    }));
  const heldId = await ctx.db.insert("heldPassageAttempts", {
    quality: held.quality,
    accuracy: held.accuracy,
    verseScores: held.verseScores,
    attemptedAt: held.attemptedAt,
    tzOffsetMinutes: held.tzOffsetMinutes,
    ...(held.durationMs !== undefined ? { durationMs: held.durationMs } : {}),
    userId: row.userId,
    packId: row.packId,
    passageMemoryId: row._id,
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
  });
  await ctx.scheduler.runAfter(HELD_ATTEMPT_BACKSTOP_MS, backstop, { heldId });
  return heldId;
}

export async function deleteHeldForPassage(
  ctx: MutationCtx,
  passageMemoryId: Id<"passageMemory">,
): Promise<void> {
  const rows = await ctx.db
    .query("heldPassageAttempts")
    .withIndex("by_passageMemoryId", (q) =>
      q.eq("passageMemoryId", passageMemoryId),
    )
    .take(8);
  for (const row of rows) await ctx.db.delete(row._id);
}

export async function deleteHeldPassageIfOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  heldId: Id<"heldPassageAttempts">,
): Promise<Doc<"heldPassageAttempts"> | null> {
  const held = await ctx.db.get(heldId);
  if (!held || held.userId !== userId) return null;
  await ctx.db.delete(held._id);
  return held;
}

/**
 * Count the held miss as if Continue was pressed, dated to its try. A
 * passage that is gone, reset, or no longer due at that time drops it.
 */
export async function applyHeldPassageRow(
  ctx: MutationCtx,
  held: Doc<"heldPassageAttempts">,
): Promise<{ applied: boolean; row: Doc<"passageMemory"> | null }> {
  await ctx.db.delete(held._id);
  const raw = await ctx.db.get(held.passageMemoryId);
  if (!raw || raw.userId !== held.userId) {
    return { applied: false, row: null };
  }
  const row = withNormalizedPieces(raw);
  if (!canHoldPassageMiss(row, held.accuracy, held.attemptedAt)) {
    return { applied: false, row };
  }
  const stamp = await stampFromHeld(ctx, held.userId, held);
  const next = await commitPassageReview(ctx, row, {
    quality: held.quality,
    accuracy: held.accuracy,
    now: held.attemptedAt,
    tzOffsetMinutes: held.tzOffsetMinutes,
    timeZone: held.timeZone,
    durationMs: held.durationMs,
    verseScores: held.verseScores,
    stamp,
  });
  return { applied: true, row: next };
}

/** Missing ids, and ids another user owns, are a no-op. */
export async function applyHeldPassageById(
  ctx: MutationCtx,
  heldId: Id<"heldPassageAttempts">,
  userId?: Id<"users">,
): Promise<Doc<"passageMemory"> | null> {
  const held = await ctx.db.get(heldId);
  if (!held || (userId && held.userId !== userId)) return null;
  const result = await applyHeldPassageRow(ctx, held);
  return result.row;
}

export async function applyLeftoverHeldPassagesForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<PassageView[]> {
  const rows = await ctx.db
    .query("heldPassageAttempts")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(LEFTOVER_HELD_CAP);
  const applied: PassageView[] = [];
  for (const held of rows) {
    const result = await applyHeldPassageRow(ctx, held);
    if (result.applied && result.row) {
      applied.push(
        toPassageView(result.row, held.attemptedAt, held.tzOffsetMinutes),
      );
    }
  }
  return applied;
}
