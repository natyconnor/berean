import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  isLearningPhase,
  type MemorySchedule,
} from "../../src/lib/memory-scheduler";
import {
  applyUnifiedGrade,
  applyUnifiedMemberGrades,
  canonicalUnifiedSchedule,
} from "../../src/lib/unified-review-schedule";
import { loadOwnedPack, loadPackMembers, type PackMember } from "./packs";
import { insertVerseMemoryReview } from "./reviewActivityDays";
import { stampFor, type DayStamp } from "./dayStamp";
import {
  adjustUserMemoryStats,
  findVerseMemory,
  isInMemory,
} from "./verseMemory";

export type UnifiedReviewMemberSchedule = MemorySchedule & {
  lastReviewedAt: number;
};

export type UnifiedReviewResult = {
  schedule: MemorySchedule;
  members: Array<{
    verseRefId: Id<"verseRefs">;
    schedule: UnifiedReviewMemberSchedule;
  }>;
};

export type UnifiedReviewInput = {
  id: Id<"packs">;
  quality: Doc<"verseMemoryReviews">["quality"];
  accuracy: number;
  now: number;
  wordCount: number;
  tzOffsetMinutes?: number;
  timeZone?: string;
  durationMs?: number;
  doneAt?: number;
  deviceId?: string;
  stamp?: DayStamp;
  clientNow?: number;
};

function toSchedule(member: PackMember): MemorySchedule {
  return {
    status: member.status,
    learnStage: member.learnStage,
    stageReps: member.stageReps,
    ease: member.ease,
    intervalDays: member.intervalDays,
    dueAt: member.dueAt,
    consecutiveCorrect: member.consecutiveCorrect,
    lapses: member.lapses,
    earlyReviewApplied: member.earlyReviewApplied ?? false,
  };
}

export async function patchMemberSchedule(
  ctx: MutationCtx,
  userId: Id<"users">,
  verseRefId: PackMember["verseRefId"],
  next: MemorySchedule,
  now: number,
  lastReviewedAt?: number,
): Promise<void> {
  const memory = await findVerseMemory(ctx, userId, verseRefId);
  if (!memory) return;

  if (memory.status !== next.status && isInMemory(memory)) {
    await adjustUserMemoryStats(ctx, userId, now, memory.status, next.status);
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
    ...(lastReviewedAt !== undefined ? { lastReviewedAt } : {}),
  });
}

/**
 * Grade every member from the rows already loaded for this recitation.
 * Returns each member's saved schedule, including `lastReviewedAt`.
 */
export async function commitUnifiedReview(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: UnifiedReviewInput,
): Promise<UnifiedReviewResult> {
  const pack = await loadOwnedPack(ctx, args.id, userId);
  if (!pack) throw new Error("Pack not found");
  if (!pack.unifiedReviewEnabled) {
    throw new Error("Unified review is not enabled for this pack");
  }
  if (pack.kind !== "scope") {
    throw new Error("Unified review is only available for scope packs");
  }

  const members = await loadPackMembers(ctx, userId, pack);
  if (members.length === 0) {
    throw new Error("Cannot record a unified review on an empty pack");
  }
  if (members.some((member) => isLearningPhase(member.status))) {
    throw new Error(
      "Cannot record a unified review while any member is still learning",
    );
  }

  const memories: Array<{
    member: PackMember;
    memory: Doc<"verseMemory">;
  }> = [];
  for (const member of members) {
    const memory = await findVerseMemory(ctx, userId, member.verseRefId);
    if (!memory) {
      throw new Error("Unified review is missing a verse memory row");
    }
    memories.push({ member, memory });
  }

  const gradeInput = {
    quality: args.quality,
    accuracy: args.accuracy,
    mode: "review" as const,
    now: args.now,
    wordCount: args.wordCount,
    tzOffsetMinutes: args.tzOffsetMinutes,
    timeZone: args.timeZone,
  };
  const memberSchedules = members.map(toSchedule);
  const nextByMember = applyUnifiedMemberGrades(memberSchedules, gradeInput);
  const next = applyUnifiedGrade(
    canonicalUnifiedSchedule(memberSchedules, args.now),
    gradeInput,
  );

  const stamp =
    args.stamp ??
    (await stampFor(ctx, userId, {
      timeZone: args.timeZone,
      doneAt: args.doneAt,
      deviceId: args.deviceId,
    }));
  const savedMembers: UnifiedReviewResult["members"] = [];
  for (const [index, { member, memory }] of memories.entries()) {
    const memberNext = nextByMember[index] ?? next;
    await insertVerseMemoryReview(ctx, args.timeZone, {
      userId,
      verseRefId: member.verseRefId,
      verseMemoryId: memory._id,
      quality: args.quality,
      accuracy: args.accuracy,
      stage: memory.learnStage,
      mode: "review",
      durationMs: args.durationMs,
      createdAt: args.now,
      ...(args.clientNow !== undefined ? { clientNow: args.clientNow } : {}),
      localDate: stamp.localDate,
      timeZone: stamp.timeZone,
    });

    await patchMemberSchedule(
      ctx,
      userId,
      member.verseRefId,
      memberNext,
      args.now,
      args.now,
    );
    savedMembers.push({
      verseRefId: member.verseRefId,
      schedule: { ...memberNext, lastReviewedAt: args.now },
    });
  }

  return { schedule: next, members: savedMembers };
}
