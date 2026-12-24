import { afterEach, describe, expect, it, vi } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import { commitUnifiedReview } from "../../convex/lib/unifiedReview";
import { acceptedStampFor } from "../../convex/lib/dayStamp";
import { findVerseMemory } from "../../convex/lib/verseMemory";
import { findOrCreateVerseRefId } from "../../convex/lib/verseRefs";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import {
  getDueBadgeSessionDelta,
  notePracticeBoardDueBadge,
  resetDueBadgeSession,
} from "./due-badge-session";
import {
  EASE_START,
  isDueForLearning,
  MAX_LEARN_STAGE,
  REVIEW_DAILY_INTERVAL_DAYS,
  REVIEW_EVERY_OTHER_INTERVAL_DAYS,
  type MemorySchedule,
} from "./memory-scheduler";

const USER = "users:u1" as Id<"users">;
const NOW = 1_700_000_000_000;
/** Pack members: two weak reviewing verses lapse; one strong stays reviewing. */
const MEMBER_COUNT = 3;
const DUE_AFTER_MISS = 2;

type Fake = ReturnType<typeof createFakeConvexCtx>;

function reviewingSchedule(weak: boolean): MemorySchedule {
  return {
    status: "reviewing",
    learnStage: MAX_LEARN_STAGE,
    stageReps: 1,
    ease: EASE_START,
    intervalDays: weak
      ? REVIEW_DAILY_INTERVAL_DAYS
      : REVIEW_EVERY_OTHER_INTERVAL_DAYS,
    dueAt: NOW,
    consecutiveCorrect: weak ? 1 : 3,
    lapses: 0,
    earlyReviewApplied: false,
  };
}

function savedMemberSchedule(memory: Doc<"verseMemory">) {
  return {
    status: memory.status,
    learnStage: memory.learnStage,
    stageReps: memory.stageReps,
    ease: memory.ease,
    intervalDays: memory.intervalDays,
    dueAt: memory.dueAt,
    consecutiveCorrect: memory.consecutiveCorrect,
    lapses: memory.lapses,
    earlyReviewApplied: memory.earlyReviewApplied,
    lastReviewedAt: memory.lastReviewedAt,
  };
}

async function seedUnifiedPack(fake: Fake): Promise<{
  packId: Id<"packs">;
  before: MemorySchedule;
}> {
  const packId: Id<"packs"> = await fake.ctx.db.insert("packs", {
    userId: USER,
    name: "John 3:16–18",
    kind: "scope",
    createdAt: NOW,
    lastOpenedAt: NOW,
    unifiedReviewEnabled: true,
    scope: {
      books: ["John"],
      chapterRanges: [{ book: "John", startChapter: 3, endChapter: 3 }],
      tags: [],
      tagMatchMode: "any",
    },
  });

  for (let i = 0; i < MEMBER_COUNT; i++) {
    const verseRefId = await findOrCreateVerseRefId(fake.ctx, USER, {
      book: "John",
      chapter: 3,
      startVerse: 16 + i,
      endVerse: 16 + i,
    });
    await fake.ctx.db.insert("verseMemory", {
      userId: USER,
      verseRefId,
      ...reviewingSchedule(i < DUE_AFTER_MISS),
      inMemory: true,
      createdAt: NOW,
    });
    await fake.ctx.db.insert("packVerses", {
      userId: USER,
      packId,
      verseRefId,
      order: i,
      createdAt: NOW,
    });
  }

  return { packId, before: reviewingSchedule(true) };
}

async function missUnifiedPack(fake: Fake) {
  const seeded = await seedUnifiedPack(fake);
  const result = await commitUnifiedReview(fake.ctx, USER, {
    id: seeded.packId,
    quality: "off",
    accuracy: 40,
    now: NOW,
    wordCount: 40,
  });
  return { ...seeded, result };
}

afterEach(() => {
  resetDueBadgeSession();
});

describe("packs.recordUnifiedReview", () => {
  it("returns each member verse's saved schedule after a miss", async () => {
    const fake = createFakeConvexCtx();
    const { result } = await missUnifiedPack(fake);

    expect(result.members).toHaveLength(MEMBER_COUNT);
    for (const member of result.members) {
      const stored = await findVerseMemory(fake.ctx, USER, member.verseRefId);
      expect(stored).not.toBeNull();
      if (!stored) continue;
      expect(member.schedule).toEqual(savedMemberSchedule(stored));
    }
  });

  it("counts a resent recitation once, even after it lapsed a member", async () => {
    const fake = createFakeConvexCtx();
    const { packId, result } = await missUnifiedPack(fake);
    const resend = (now: number) =>
      commitUnifiedReview(fake.ctx, USER, {
        id: packId,
        quality: "off",
        accuracy: 40,
        now: now + 5000,
        clientNow: now,
        wordCount: 40,
      });

    const again = await resend(NOW);
    expect(again.members).toEqual(result.members);
    expect(again.schedule.dueAt).toBe(
      Math.min(...result.members.map((member) => member.schedule.dueAt)),
    );
    expect(fake.rows("verseMemoryReviews")).toHaveLength(MEMBER_COUNT);

    // A different try is not taken for the saved one.
    await expect(resend(NOW + 1)).rejects.toThrow(/still learning/);
  });

  it("held badge goes −1 for a missed pack and +1 for each member now due", async () => {
    const fake = createFakeConvexCtx();
    const { packId, before, result } = await missUnifiedPack(fake);
    const dueNow = result.members.filter((member) =>
      isDueForLearning(member.schedule, NOW),
    ).length;
    expect(dueNow).toBe(DUE_AFTER_MISS);

    const held = 8;
    const applyMiss = () =>
      notePracticeBoardDueBadge({
        unifiedPackId: packId,
        before,
        after: result.schedule,
        now: NOW,
        members: result.members,
      });

    applyMiss();
    expect(held + getDueBadgeSessionDelta()).toBe(held - 1 + dueNow);

    applyMiss();
    expect(held + getDueBadgeSessionDelta()).toBe(held - 1 + dueNow);
  });

  it("schedules from accepted time, not a device now that is a day off", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const fake = createFakeConvexCtx();
    const { packId } = await seedUnifiedPack(fake);
    const stamp = await acceptedStampFor(fake.ctx, USER, {});
    const result = await commitUnifiedReview(fake.ctx, USER, {
      id: packId,
      quality: "off",
      accuracy: 40,
      now: stamp.at,
      clientNow: NOW + 86_400_000,
      stamp,
      wordCount: 40,
    });
    expect(stamp.at).toBe(NOW);
    expect(result.members[0]?.schedule.lastReviewedAt).toBe(NOW);
    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      createdAt: NOW,
      clientNow: NOW + 86_400_000,
    });
    vi.restoreAllMocks();
  });
});
