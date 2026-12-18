import { v } from "convex/values";

import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { adjustUserMemoryStats } from "./verseMemory";
import { applyLeftoverHeldPassagesForUser } from "./heldPassageAttempts";
import { passageViewValidator } from "./passageValues";
import { insertVerseMemoryReview } from "./reviewActivityDays";
import {
  acceptedStampFor,
  isRetryOfClientNow,
  stampArgValidators,
  stampFor,
  stampFromHeld,
  type DayStamp,
  type StampArgs,
} from "./dayStamp";
import { startOfZonedDay, normalizeTimeZone } from "../../src/lib/day-time";
import {
  isDueForReview,
  isLearningLocked,
  isReviewPhase,
  LEARN_PROGRESS_ACCURACY,
  planVerseAttemptSchedule,
  type MemorySchedule,
} from "../../src/lib/memory-scheduler";
import { HELD_ATTEMPT_BACKSTOP_MS } from "../../src/lib/held-verse-attempt";

export { acceptedStampFor, HELD_ATTEMPT_BACKSTOP_MS, stampArgValidators };

const LEFTOVER_HELD_CAP = 50;

export function scheduleFromMemory(memory: Doc<"verseMemory">): MemorySchedule {
  return {
    status: memory.status,
    learnStage: memory.learnStage,
    stageReps: memory.stageReps ?? 0,
    ease: memory.ease,
    intervalDays: memory.intervalDays,
    dueAt: memory.dueAt,
    consecutiveCorrect: memory.consecutiveCorrect,
    lapses: memory.lapses,
    earlyReviewApplied: memory.earlyReviewApplied ?? false,
  };
}

export async function findHeldForVerse(
  ctx: MutationCtx,
  userId: Id<"users">,
  verseRefId: Id<"verseRefs">,
): Promise<Doc<"heldVerseAttempts"> | null> {
  return await ctx.db
    .query("heldVerseAttempts")
    .withIndex("by_userId_verseRefId", (q) =>
      q.eq("userId", userId).eq("verseRefId", verseRefId),
    )
    .unique();
}

export async function hasCountedReviewToday(
  ctx: MutationCtx,
  verseMemoryId: Id<"verseMemory">,
  now: number,
  timeZone?: string,
): Promise<boolean> {
  const tz = normalizeTimeZone(timeZone ?? "UTC");
  const dayStart = startOfZonedDay(now, tz);
  const rows = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_verseMemoryId_createdAt", (q) =>
      q.eq("verseMemoryId", verseMemoryId).gte("createdAt", dayStart),
    )
    .take(32);
  return rows.some((row) => row.holdSchedule !== true);
}

export async function deleteHeldIfOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  heldId: Id<"heldVerseAttempts">,
): Promise<Doc<"heldVerseAttempts"> | null> {
  const held = await ctx.db.get(heldId);
  if (!held || held.userId !== userId) return null;
  await ctx.db.delete(held._id);
  return held;
}

export async function replaceHeldForVerse(
  ctx: MutationCtx,
  held: Omit<Doc<"heldVerseAttempts">, "_id" | "_creationTime"> &
    StampArgs & { stamp?: DayStamp },
): Promise<Id<"heldVerseAttempts">> {
  const existing = await findHeldForVerse(ctx, held.userId, held.verseRefId);
  if (existing) await ctx.db.delete(existing._id);
  const stamp =
    held.stamp ??
    (await stampFor(ctx, held.userId, {
      timeZone: held.timeZone,
      doneAt: held.doneAt,
      deviceId: held.deviceId,
    }));
  return await ctx.db.insert("heldVerseAttempts", {
    userId: held.userId,
    verseRefId: held.verseRefId,
    verseMemoryId: held.verseMemoryId,
    quality: held.quality,
    accuracy: held.accuracy,
    answer: held.answer,
    attemptedAt: held.attemptedAt,
    stage: held.stage,
    mode: held.mode,
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
    ...(held.durationMs !== undefined ? { durationMs: held.durationMs } : {}),
    ...(held.wordCount !== undefined ? { wordCount: held.wordCount } : {}),
    ...(held.tzOffsetMinutes !== undefined
      ? { tzOffsetMinutes: held.tzOffsetMinutes }
      : {}),
  });
}

export function canHoldColdMiss(
  memory: Doc<"verseMemory">,
  accuracy: number,
  now: number,
): boolean {
  const current = scheduleFromMemory(memory);
  return (
    isReviewPhase(memory.status) &&
    isDueForReview(current, now) &&
    accuracy < LEARN_PROGRESS_ACCURACY
  );
}

export async function recordCountedVerseAttempt(
  ctx: MutationCtx,
  memory: Doc<"verseMemory">,
  args: {
    quality: Doc<"verseMemoryReviews">["quality"];
    accuracy: number;
    stage: number;
    mode: Doc<"verseMemoryReviews">["mode"];
    durationMs?: number;
    now: number;
    wordCount?: number;
    tzOffsetMinutes?: number;
    timeZone?: string;
    hint?: "first-letters";
    holdSchedule?: boolean;
    refresherUsed?: boolean;
    replaceHeldId?: Id<"heldVerseAttempts">;
    doneAt?: number;
    deviceId?: string;
  },
): Promise<MemorySchedule> {
  const current = scheduleFromMemory(memory);
  const stamp = await acceptedStampFor(ctx, memory.userId, args);
  if (
    isLearningLocked(
      { ...current, lastReviewedAt: memory.lastReviewedAt },
      stamp.at,
    )
  ) {
    return current;
  }
  let heldMissAccuracy: number | undefined;
  if (args.replaceHeldId) {
    const held = await deleteHeldIfOwned(
      ctx,
      memory.userId,
      args.replaceHeldId,
    );
    heldMissAccuracy = held?.accuracy;
  }
  const holdSchedule = args.holdSchedule === true;
  const refresherUsed = args.refresherUsed === true;
  if (
    !holdSchedule &&
    refresherUsed &&
    isReviewPhase(memory.status) &&
    (await hasCountedReviewToday(ctx, memory._id, stamp.at, args.timeZone))
  ) {
    return current;
  }
  return await commitCountedReview(ctx, memory, {
    ...args,
    holdSchedule,
    refresherUsed,
    heldMissAccuracy,
    now: stamp.at,
    clientNow: args.now,
    stamp,
  });
}

async function commitCountedReview(
  ctx: MutationCtx,
  memory: Doc<"verseMemory">,
  args: {
    quality: Doc<"verseMemoryReviews">["quality"];
    accuracy: number;
    stage: number;
    mode: Doc<"verseMemoryReviews">["mode"];
    durationMs?: number;
    now: number;
    wordCount?: number;
    tzOffsetMinutes?: number;
    timeZone?: string;
    hint?: "first-letters";
    holdSchedule?: boolean;
    refresherUsed?: boolean;
    heldMissAccuracy?: number;
    doneAt?: number;
    deviceId?: string;
    stamp?: DayStamp;
    clientNow?: number;
  },
): Promise<MemorySchedule> {
  const current = scheduleFromMemory(memory);
  const holdSchedule = args.holdSchedule === true;
  const refresherUsed = args.refresherUsed === true;
  const clientNow = args.clientNow ?? args.now;

  const existingRows = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_verseMemoryId_createdAt", (q) =>
      q.eq("verseMemoryId", memory._id),
    )
    .collect();
  if (existingRows.some((row) => isRetryOfClientNow(row, clientNow))) {
    return current;
  }

  const stamp =
    args.stamp ??
    (await stampFor(ctx, memory.userId, {
      timeZone: args.timeZone,
      doneAt: args.doneAt,
      deviceId: args.deviceId,
    }));

  await insertVerseMemoryReview(ctx, args.timeZone, {
    userId: memory.userId,
    verseRefId: memory.verseRefId,
    verseMemoryId: memory._id,
    quality: args.quality,
    accuracy: args.accuracy,
    stage: args.stage,
    mode: args.mode,
    durationMs: args.durationMs,
    createdAt: args.now,
    ...(args.clientNow !== undefined ? { clientNow: args.clientNow } : {}),
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
    ...(args.hint ? { hint: args.hint } : {}),
    ...(holdSchedule ? { holdSchedule: true } : {}),
    ...(refresherUsed ? { refresherUsed: true } : {}),
  });

  const { next, patch } = planVerseAttemptSchedule(current, {
    quality: args.quality,
    accuracy: args.accuracy,
    mode: args.mode,
    now: args.now,
    wordCount: args.wordCount,
    tzOffsetMinutes: args.tzOffsetMinutes,
    timeZone: args.timeZone,
    holdSchedule,
    refresherUsed,
    heldMissAccuracy: args.heldMissAccuracy,
  });

  if (!patch) return next;

  if (memory.status !== next.status) {
    await adjustUserMemoryStats(
      ctx,
      memory.userId,
      args.now,
      memory.status,
      next.status,
    );
  }

  await ctx.db.patch(memory._id, {
    status: next.status,
    learnStage: next.learnStage,
    stageReps: next.stageReps,
    ease: next.ease,
    intervalDays: next.intervalDays,
    dueAt: next.dueAt,
    consecutiveCorrect: next.consecutiveCorrect,
    lapses: next.lapses,
    earlyReviewApplied: next.earlyReviewApplied,
    lastReviewedAt: args.now,
  });

  return next;
}

export async function applyHeldRow(
  ctx: MutationCtx,
  held: Doc<"heldVerseAttempts">,
): Promise<{ applied: boolean; schedule: MemorySchedule | null }> {
  const memory = await ctx.db.get(held.verseMemoryId);
  if (!memory || memory.userId !== held.userId) {
    await ctx.db.delete(held._id);
    return { applied: false, schedule: null };
  }

  if (
    await hasCountedReviewToday(
      ctx,
      memory._id,
      held.attemptedAt,
      held.timeZone,
    )
  ) {
    await ctx.db.delete(held._id);
    return { applied: false, schedule: scheduleFromMemory(memory) };
  }

  const stamp = await stampFromHeld(ctx, held.userId, held);
  const schedule = await commitCountedReview(ctx, memory, {
    quality: held.quality,
    accuracy: held.accuracy,
    stage: held.stage,
    mode: held.mode,
    durationMs: held.durationMs,
    now: held.attemptedAt,
    wordCount: held.wordCount,
    tzOffsetMinutes: held.tzOffsetMinutes,
    timeZone: held.timeZone,
    stamp,
  });
  const stillHeld = await ctx.db.get(held._id);
  if (stillHeld) await ctx.db.delete(held._id);
  return { applied: true, schedule };
}

export async function applyHeldById(
  ctx: MutationCtx,
  heldId: Id<"heldVerseAttempts">,
  userId?: Id<"users">,
): Promise<{ applied: boolean; schedule: MemorySchedule | null }> {
  const held = await ctx.db.get(heldId);
  if (!held) return { applied: false, schedule: null };
  if (userId && held.userId !== userId) {
    return { applied: false, schedule: null };
  }
  return await applyHeldRow(ctx, held);
}

export async function applyLeftoverHeldForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Array<{ verseRefId: Id<"verseRefs">; schedule: MemorySchedule }>> {
  const rows = await ctx.db
    .query("heldVerseAttempts")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(LEFTOVER_HELD_CAP);
  const applied: Array<{
    verseRefId: Id<"verseRefs">;
    schedule: MemorySchedule;
  }> = [];
  for (const held of rows) {
    const result = await applyHeldRow(ctx, held);
    if (result.applied && result.schedule) {
      applied.push({
        verseRefId: held.verseRefId,
        schedule: result.schedule,
      });
    }
  }
  return applied;
}

const leftoverScheduleValidator = v.object({
  status: v.union(
    v.literal("new"),
    v.literal("learning"),
    v.literal("reviewing"),
    v.literal("mastered"),
  ),
  learnStage: v.number(),
  stageReps: v.number(),
  ease: v.number(),
  intervalDays: v.number(),
  dueAt: v.number(),
  consecutiveCorrect: v.number(),
  lapses: v.number(),
  earlyReviewApplied: v.boolean(),
});

export const leftoverHeldAttemptsResultValidator = v.object({
  applied: v.number(),
  verses: v.array(
    v.object({
      verseRefId: v.id("verseRefs"),
      schedule: leftoverScheduleValidator,
    }),
  ),
  passages: v.array(passageViewValidator),
});

export async function applyAllLeftoverHeldAttempts(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<{
  applied: number;
  verses: Array<{ verseRefId: Id<"verseRefs">; schedule: MemorySchedule }>;
  passages: Awaited<ReturnType<typeof applyLeftoverHeldPassagesForUser>>;
}> {
  const verses = await applyLeftoverHeldForUser(ctx, userId);
  const passages = await applyLeftoverHeldPassagesForUser(ctx, userId);
  return {
    applied: verses.length + passages.length,
    verses,
    passages,
  };
}

export { commitCountedReview };
