import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { holdAttempt, recordAttempt } from "../../convex/verseMemory";
import {
  applyAllLeftoverHeldAttempts,
  applyHeldById,
  applyHeldRow,
  applyLeftoverHeldForUser,
  commitCountedReview,
  hasCountedReviewToday,
  replaceHeldForVerse,
} from "../../convex/lib/heldVerseAttempts";
import { stopMemorizingVerse } from "../../convex/lib/verseMemory";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { DAY_MS } from "./memory-scheduler";

const USER = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;
const VERSE_REF = "verseRefs:v1" as Id<"verseRefs">;
// 2026-07-12 04:30 UTC = Saturday 2026-07-11 21:30 PDT (America/Los_Angeles).
const SAT_NIGHT_PDT = Date.parse("2026-07-12T04:30:00.000Z");

async function seedDueReviewMemory(
  fake: ReturnType<typeof createFakeConvexCtx>,
  overrides: Partial<Doc<"verseMemory">> = {},
): Promise<Doc<"verseMemory">> {
  const id = await fake.ctx.db.insert("verseMemory", {
    userId: USER,
    verseRefId: VERSE_REF,
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 7,
    dueAt: SAT_NIGHT_PDT - DAY_MS,
    consecutiveCorrect: 4,
    lapses: 0,
    earlyReviewApplied: false,
    inMemory: true,
    isHearted: true,
    createdAt: SAT_NIGHT_PDT - 30 * DAY_MS,
    ...overrides,
  });
  await fake.ctx.db.insert("userMemoryStats", {
    userId: USER,
    new: 0,
    learning: 0,
    reviewing: 1,
    mastered: 0,
    total: 1,
    updatedAt: SAT_NIGHT_PDT - DAY_MS,
  });
  return (await fake.ctx.db.get(id)) as Doc<"verseMemory">;
}

describe("commitCountedReview", () => {
  const perfectReview = {
    quality: "exact" as const,
    accuracy: 100,
    stage: 3,
    mode: "review" as const,
    now: SAT_NIGHT_PDT,
    timeZone: "America/Los_Angeles",
  };

  it("logs the review and moves userMemoryStats when the status changes", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake, { intervalDays: 20 });

    const next = await commitCountedReview(fake.ctx, memory, perfectReview);

    expect(next.status).toBe("mastered");
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      status: "mastered",
      lastReviewedAt: SAT_NIGHT_PDT,
    });
    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({
      reviewing: 0,
      mastered: 1,
      total: 1,
    });
  });

  it("is idempotent when retried with the same now", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake, { intervalDays: 20 });
    await commitCountedReview(fake.ctx, memory, perfectReview);

    const latest = (await fake.ctx.db.get(memory._id)) as Doc<"verseMemory">;
    const retry = await commitCountedReview(fake.ctx, latest, perfectReview);

    expect(retry.status).toBe("mastered");
    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({
      reviewing: 0,
      mastered: 1,
      total: 1,
    });
  });

  it("stores one row when retried with the same client now", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake, { intervalDays: 20 });
    const args = {
      ...perfectReview,
      now: SAT_NIGHT_PDT + 10_000,
      clientNow: SAT_NIGHT_PDT,
    };
    await commitCountedReview(fake.ctx, memory, args);
    const latest = (await fake.ctx.db.get(memory._id)) as Doc<"verseMemory">;
    await commitCountedReview(fake.ctx, latest, args);

    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      createdAt: SAT_NIGHT_PDT + 10_000,
      clientNow: SAT_NIGHT_PDT,
    });
  });

  it("treats a retry of a pre-deploy row as the same save", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake, { intervalDays: 20 });
    await fake.ctx.db.insert("verseMemoryReviews", {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "exact",
      accuracy: 100,
      stage: 3,
      mode: "review",
      createdAt: SAT_NIGHT_PDT,
    });

    await commitCountedReview(fake.ctx, memory, {
      ...perfectReview,
      now: SAT_NIGHT_PDT + 10_000,
      clientNow: SAT_NIGHT_PDT,
    });

    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(fake.rows("verseMemoryReviews")[0]?.clientNow).toBeUndefined();
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      intervalDays: 20,
    });
  });

  it("logs holdSchedule attempts without mutating verseMemory or userMemoryStats", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);

    await commitCountedReview(fake.ctx, memory, {
      quality: "off",
      accuracy: 40,
      stage: 1,
      mode: "review",
      now: SAT_NIGHT_PDT,
      hint: "first-letters",
      holdSchedule: true,
    });

    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      holdSchedule: true,
      hint: "first-letters",
    });
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      status: "reviewing",
      intervalDays: 7,
      lapses: 0,
    });
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({
      reviewing: 1,
      learning: 0,
    });
  });
});

describe("held verse attempt lifecycle", () => {
  it("keeps at most one held row per verse via replaceHeldForVerse", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);

    const firstId = await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "close",
      accuracy: 70,
      answer: "first try",
      attemptedAt: SAT_NIGHT_PDT,
      stage: 3,
      mode: "review",
    });
    const secondId = await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "off",
      accuracy: 40,
      answer: "second try",
      attemptedAt: SAT_NIGHT_PDT + 1000,
      stage: 3,
      mode: "review",
    });

    expect(secondId).not.toBe(firstId);
    expect(fake.rows("heldVerseAttempts")).toHaveLength(1);
    expect(fake.rows("heldVerseAttempts")[0]).toMatchObject({
      _id: secondId,
      accuracy: 40,
    });
  });

  async function holdMiss(
    fake: ReturnType<typeof createFakeConvexCtx>,
    memory: Doc<"verseMemory">,
  ): Promise<Id<"heldVerseAttempts">> {
    return await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "off",
      accuracy: 35,
      answer: "wrong",
      attemptedAt: SAT_NIGHT_PDT,
      stage: 3,
      mode: "review",
      timeZone: "America/Los_Angeles",
    });
  }

  it("refuses to apply another user's held row and leaves it in place", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldId = await holdMiss(fake, memory);

    expect(await applyHeldById(fake.ctx, heldId, OTHER_USER)).toEqual({
      applied: false,
      schedule: null,
    });
    expect(fake.rows("heldVerseAttempts")).toHaveLength(1);
    expect(fake.rows("verseMemoryReviews")).toHaveLength(0);
  });

  it("schedules a held miss from its held accepted time when applied later", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldAt = SAT_NIGHT_PDT - 60_000;
    const heldId = await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "off",
      accuracy: 35,
      answer: "wrong",
      attemptedAt: heldAt,
      stage: 3,
      mode: "review",
      timeZone: "America/Los_Angeles",
    });
    const held = (await fake.ctx.db.get(heldId)) as Doc<"heldVerseAttempts">;
    expect(held.attemptedAt).toBe(heldAt);

    await applyHeldRow(fake.ctx, held);

    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      createdAt: heldAt,
    });
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      lastReviewedAt: heldAt,
    });
  });

  it("applies a held miss as a counted lapse and consumes the held row", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldId = await holdMiss(fake, memory);

    const applied = await applyHeldById(fake.ctx, heldId, USER);

    expect(applied.applied).toBe(true);
    expect(fake.rows("heldVerseAttempts")).toHaveLength(0);
    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      lapses: 1,
      lastReviewedAt: SAT_NIGHT_PDT,
    });
  });

  it("drops the held miss when the user stops memorizing the verse", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldId = await holdMiss(fake, memory);
    const otherHeldId = await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: "verseRefs:v2" as Id<"verseRefs">,
      verseMemoryId: "verseMemory:v2" as Id<"verseMemory">,
      quality: "off",
      accuracy: 35,
      answer: "wrong",
      attemptedAt: SAT_NIGHT_PDT,
      stage: 3,
      mode: "review",
    });

    await stopMemorizingVerse(fake.ctx, USER, VERSE_REF, SAT_NIGHT_PDT);

    expect(fake.rows("heldVerseAttempts").map((row) => row._id)).toEqual([
      otherHeldId,
    ]);
    // Memorizing it again must not bring the miss back.
    await fake.ctx.db.patch(memory._id, { inMemory: true });
    expect(await applyHeldById(fake.ctx, heldId)).toEqual({
      applied: false,
      schedule: null,
    });
    expect(await fake.ctx.db.get(memory._id)).toEqual(memory);
    expect(fake.rows("verseMemoryReviews")).toHaveLength(0);
  });

  it.each([false, undefined])(
    "drops a leftover held miss uncounted with inMemory %s",
    async (inMemory) => {
      const fake = createFakeConvexCtx();
      // Just graduated, so counting the miss would drop it back to Learning.
      const memory = await seedDueReviewMemory(fake, {
        ease: 1.8,
        intervalDays: 1,
        inMemory,
      });
      const [stats] = fake.rows("userMemoryStats");
      await holdMiss(fake, memory);

      expect(await applyLeftoverHeldForUser(fake.ctx, USER)).toEqual([]);

      expect(fake.rows("heldVerseAttempts")).toHaveLength(0);
      expect(fake.rows("verseMemoryReviews")).toHaveLength(0);
      expect(await fake.ctx.db.get(memory._id)).toEqual(memory);
      expect(fake.rows("userMemoryStats")).toEqual([stats]);
    },
  );

  it("treats applying the same held row twice as a no-op", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldId = await holdMiss(fake, memory);
    await applyHeldById(fake.ctx, heldId, USER);

    expect(await applyHeldById(fake.ctx, heldId, USER)).toEqual({
      applied: false,
      schedule: null,
    });
    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
  });

  // Sat 2026-07-11 10:00 PDT = 17:00 UTC: same Pacific day as SAT_NIGHT_PDT,
  // but the previous UTC day.
  const SAT_MORNING_PDT = Date.parse("2026-07-11T17:00:00.000Z");

  async function seedMorningReview(
    fake: ReturnType<typeof createFakeConvexCtx>,
    memory: Doc<"verseMemory">,
  ): Promise<void> {
    await fake.ctx.db.insert("verseMemoryReviews", {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "exact",
      accuracy: 100,
      stage: 3,
      mode: "review",
      createdAt: SAT_MORNING_PDT,
    });
  }

  it("decides 'counted today' by the user's local calendar day", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    await seedMorningReview(fake, memory);

    expect(
      await hasCountedReviewToday(
        fake.ctx,
        memory._id,
        SAT_NIGHT_PDT,
        "America/Los_Angeles",
      ),
    ).toBe(true);
    expect(
      await hasCountedReviewToday(fake.ctx, memory._id, SAT_NIGHT_PDT, "UTC"),
    ).toBe(false);
  });

  it("drops a held miss when a counted review already exists that local day", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    await seedMorningReview(fake, memory);
    const heldId = await holdMiss(fake, memory);

    const held = (await fake.ctx.db.get(heldId)) as Doc<"heldVerseAttempts">;
    const result = await applyHeldRow(fake.ctx, held);
    expect(result.applied).toBe(false);
    expect(fake.rows("heldVerseAttempts")).toHaveLength(0);
    expect(fake.rows("verseMemoryReviews")).toHaveLength(1);
  });

  it("cleans up orphaned held rows when verseMemory is missing during leftover sweep", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("heldVerseAttempts", {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: "verseMemory:deleted" as Id<"verseMemory">,
      quality: "off",
      accuracy: 50,
      answer: "orphan",
      attemptedAt: SAT_NIGHT_PDT,
      stage: 3,
      mode: "review",
    });

    const applied = await applyLeftoverHeldForUser(fake.ctx, USER);
    expect(applied).toEqual([]);
    expect(fake.rows("heldVerseAttempts")).toHaveLength(0);
  });

  it("returns the verseRefId and saved schedule for each leftover it applied", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    await holdMiss(fake, memory);

    const applied = await applyLeftoverHeldForUser(fake.ctx, USER);

    expect(applied).toHaveLength(1);
    expect(applied[0]?.verseRefId).toBe(VERSE_REF);
    expect(applied[0]?.schedule.status).toBe("reviewing");
    expect(applied[0]?.schedule.lapses).toBe(1);
    expect(typeof applied[0]?.schedule.dueAt).toBe("number");
  });

  it("applyAllLeftoverHeldAttempts returns applied verses and passages", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    await holdMiss(fake, memory);

    const result = await applyAllLeftoverHeldAttempts(fake.ctx, USER);

    expect(result.applied).toBe(1);
    expect(result.verses).toHaveLength(1);
    expect(result.verses[0]?.verseRefId).toBe(VERSE_REF);
    expect(result.verses[0]?.schedule.status).toBe("reviewing");
    expect(result.passages).toEqual([]);
  });
});

describe("practice mutations use accepted time", () => {
  const DEVICE_NOW = SAT_NIGHT_PDT + DAY_MS;
  type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
  const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
  const recordHandler = handlerOf(recordAttempt);
  const holdHandler = handlerOf(holdAttempt);

  function withAuth(fake: ReturnType<typeof createFakeConvexCtx>) {
    fake.signIn(USER);
    return fake;
  }

  async function seedRefAndMemory(
    fake: ReturnType<typeof createFakeConvexCtx>,
  ) {
    const verseRefId: Id<"verseRefs"> = await fake.ctx.db.insert("verseRefs", {
      userId: USER,
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
    await seedDueReviewMemory(fake, { verseRefId });
    return verseRefId;
  }

  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SAT_NIGHT_PDT);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("records a try from server time when the device clock is a day off", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const verseRefId = await seedRefAndMemory(fake);
    await recordHandler(fake.ctx, {
      verseRefId,
      quality: "exact",
      accuracy: 100,
      stage: 3,
      mode: "review",
      now: DEVICE_NOW,
      timeZone: "America/Los_Angeles",
    });
    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      createdAt: SAT_NIGHT_PDT,
      clientNow: DEVICE_NOW,
    });
    expect(fake.rows("verseMemory")[0]).toMatchObject({
      lastReviewedAt: SAT_NIGHT_PDT,
    });
  });

  it("holds a miss at the accepted time so a later apply uses that moment", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const verseRefId = await seedRefAndMemory(fake);
    await holdHandler(fake.ctx, {
      verseRefId,
      quality: "off",
      accuracy: 35,
      answer: "wrong",
      stage: 3,
      mode: "review",
      now: DEVICE_NOW,
      timeZone: "America/Los_Angeles",
    });
    expect(fake.rows("heldVerseAttempts")[0]).toMatchObject({
      attemptedAt: SAT_NIGHT_PDT,
    });
  });
});
