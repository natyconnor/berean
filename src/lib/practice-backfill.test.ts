import { describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  clearPracticeBackfillState,
  pickLegacyTimeZone,
  runPracticeBackfillStep,
  startPracticeBackfill,
} from "../../convex/lib/practiceBackfill";
import { insertVerseMemoryReview } from "../../convex/lib/reviewActivityDays";
import { countPracticeDay, stampFor } from "../../convex/lib/dayStamp";
import {
  backfillPracticeDays,
  checkPracticeBackfill,
} from "../../convex/migrations";
import { continuePracticeBackfill } from "../../convex/serverClock";
import { reviewActivity } from "../../convex/verseMemory";
import { startOfZonedDay, zonedDateKey } from "./day-time";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { DAY_MS } from "./memory-scheduler";

const USER = "users:u" as Id<"users">;
const NY = "America/New_York";
const LA = "America/Los_Angeles";
const NOW = Date.parse("2026-07-12T16:00:00.000Z");
const NEXT = "nextStep" as never;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;

function withAuth(fake: ReturnType<typeof createFakeConvexCtx>) {
  (fake.ctx as { auth: unknown }).auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
  };
  return fake;
}

async function drain(fake: ReturnType<typeof createFakeConvexCtx>) {
  while (fake.scheduled.length > 0) {
    fake.scheduled.shift();
    await runPracticeBackfillStep(fake.ctx, USER, NEXT);
  }
}

async function startAndDrain(
  fake: ReturnType<typeof createFakeConvexCtx>,
  zone?: string,
) {
  await startPracticeBackfill(fake.ctx, USER, zone, NEXT);
  await drain(fake);
}

function timeState(fake: ReturnType<typeof createFakeConvexCtx>) {
  return fake.rows("userTimeState")[0] as Doc<"userTimeState"> | undefined;
}

function practiceDays(fake: ReturnType<typeof createFakeConvexCtx>) {
  return fake
    .rows("userPracticeDays")
    .map((row) => ({
      localDate: row.localDate as string,
      count: row.count as number,
      accuracySum: row.accuracySum as number,
      accuracyCount: row.accuracyCount as number,
    }))
    .sort((a, b) => a.localDate.localeCompare(b.localDate));
}

function review(
  verse: number,
  overrides: Partial<Doc<"verseMemoryReviews">> = {},
): Omit<Doc<"verseMemoryReviews">, "_id" | "_creationTime"> {
  return {
    userId: USER,
    verseRefId: `verseRefs:${verse}` as Id<"verseRefs">,
    verseMemoryId: `verseMemory:${verse}` as Id<"verseMemory">,
    quality: "exact",
    accuracy: 90,
    stage: 3,
    mode: "review",
    createdAt: NOW,
    ...overrides,
  };
}

async function seedLegacyDay(
  fake: ReturnType<typeof createFakeConvexCtx>,
  timeZone: string,
  createdAt: number,
  count: number,
  updatedAt: number,
  state?: { backfilled?: boolean; version?: number },
  userId: Id<"users"> = USER,
) {
  const dayStart = startOfZonedDay(createdAt, timeZone);
  await fake.ctx.db.insert("userMemoryReviewDays", {
    userId,
    timeZone,
    dayStart,
    count,
    accuracySum: 90 * count,
    accuracyCount: count,
  });
  const existing = fake
    .rows("userMemoryReviewDayState")
    .find((row) => row.userId === userId && row.timeZone === timeZone);
  if (!existing) {
    await fake.ctx.db.insert("userMemoryReviewDayState", {
      userId,
      timeZone,
      backfilled: state?.backfilled ?? true,
      version: state?.version ?? 2,
      updatedAt,
    });
  }
  return dayStart;
}

describe("pickLegacyTimeZone", () => {
  it("picks the zone whose newest day is latest", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW - 2 * DAY_MS, 1, NOW - DAY_MS);
    await seedLegacyDay(fake, LA, NOW, 1, NOW - 10 * DAY_MS);
    expect(await pickLegacyTimeZone(fake.ctx, USER, "UTC")).toBe(LA);
  });

  it("breaks a newest-day tie with the later state updatedAt", async () => {
    const fake = createFakeConvexCtx();
    const dayStart = startOfZonedDay(NOW, "UTC");
    for (const [timeZone, updatedAt] of [
      [NY, NOW - 10_000],
      [LA, NOW],
    ] as const) {
      await fake.ctx.db.insert("userMemoryReviewDays", {
        userId: USER,
        timeZone,
        dayStart,
        count: 1,
        accuracySum: 90,
        accuracyCount: 1,
      });
      await fake.ctx.db.insert("userMemoryReviewDayState", {
        userId: USER,
        timeZone,
        backfilled: true,
        version: 2,
        updatedAt,
      });
    }
    expect(await pickLegacyTimeZone(fake.ctx, USER, "UTC")).toBe(LA);
  });

  it("falls back to the device zone when there are no totals", async () => {
    const fake = createFakeConvexCtx();
    expect(await pickLegacyTimeZone(fake.ctx, USER, NY)).toBe(NY);
  });

  it("ignores a v1 verse-only zone and uses the device zone", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW, 3, NOW, { version: 1 });
    expect(await pickLegacyTimeZone(fake.ctx, USER, LA)).toBe(LA);
  });

  it("ignores an interrupted recount and uses the device zone", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW, 3, NOW, { backfilled: false });
    expect(await pickLegacyTimeZone(fake.ctx, USER, LA)).toBe(LA);
  });
});

describe("practice backfill", () => {
  it("copies unstamped legacy days and skips stamped tries already counted", async () => {
    const fake = createFakeConvexCtx();
    const oldAt = NOW - 3 * DAY_MS;
    await seedLegacyDay(fake, NY, oldAt, 2, NOW);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: oldAt }),
    );
    await insertVerseMemoryReview(
      fake.ctx,
      NY,
      review(2, {
        createdAt: NOW,
        localDate: zonedDateKey(NOW, NY),
        timeZone: NY,
      }),
    );

    await startAndDrain(fake, NY);

    const state = timeState(fake);
    expect(state?.legacyTimeZone).toBe(NY);
    expect(state?.practiceBackfilledAt).toBeDefined();
    expect(state?.practiceBackfill).toBeUndefined();
    expect(practiceDays(fake)).toEqual([
      {
        localDate: zonedDateKey(oldAt, NY),
        count: 2,
        accuracySum: 180,
        accuracyCount: 2,
      },
      {
        localDate: zonedDateKey(NOW, NY),
        count: 1,
        accuracySum: 90,
        accuracyCount: 1,
      },
    ]);
  });

  it("is idempotent: a second run adds nothing", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 3, NOW);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake, NY);
    const once = practiceDays(fake);
    await startAndDrain(fake, NY);
    await runPracticeBackfillStep(fake.ctx, USER, NEXT);
    expect(practiceDays(fake)).toEqual(once);
  });

  it("counts a try saved mid-backfill exactly once", async () => {
    const fake = createFakeConvexCtx();
    const oldAt = NOW - 2 * DAY_MS;
    await seedLegacyDay(fake, NY, oldAt, 1, NOW);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: oldAt }),
    );
    await insertVerseMemoryReview(
      fake.ctx,
      NY,
      review(2, {
        createdAt: NOW - 60_000,
        localDate: zonedDateKey(NOW - 60_000, NY),
        timeZone: NY,
      }),
    );

    await startPracticeBackfill(fake.ctx, USER, NY, NEXT);
    const midDate = zonedDateKey(NOW, NY);
    await insertVerseMemoryReview(
      fake.ctx,
      NY,
      review(3, { createdAt: NOW, localDate: midDate, timeZone: NY }),
    );
    await drain(fake);

    const today = practiceDays(fake).find((day) => day.localDate === midDate);
    expect(today?.count).toBe(2);
  });

  it("builds from unstamped logs in the device zone when there are no totals", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake, LA);
    expect(timeState(fake)?.legacyTimeZone).toBe(LA);
    expect(practiceDays(fake)).toEqual([
      {
        localDate: zonedDateKey(NOW - DAY_MS, LA),
        count: 1,
        accuracySum: 90,
        accuracyCount: 1,
      },
    ]);
  });

  it("adds a legacy day onto a stamped row for the same date", async () => {
    const fake = createFakeConvexCtx();
    const oldAt = NOW - 3 * DAY_MS;
    await seedLegacyDay(fake, NY, oldAt, 2, NOW);
    const oldDate = zonedDateKey(oldAt, NY);
    await insertVerseMemoryReview(
      fake.ctx,
      LA,
      review(2, {
        createdAt: NOW,
        localDate: oldDate,
        timeZone: LA,
      }),
    );

    await startAndDrain(fake, NY);
    expect(practiceDays(fake).find((day) => day.localDate === oldDate)).toEqual(
      {
        localDate: oldDate,
        count: 3,
        accuracySum: 270,
        accuracyCount: 3,
      },
    );
  });

  it("builds from logs when the only totals are v1 verse-only", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 10, NOW, { version: 1 });
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake, LA);
    expect(timeState(fake)?.legacyTimeZone).toBe(LA);
    expect(practiceDays(fake)).toEqual([
      {
        localDate: zonedDateKey(NOW - DAY_MS, LA),
        count: 1,
        accuracySum: 90,
        accuracyCount: 1,
      },
    ]);
  });

  it("builds from logs when the only totals are an interrupted recount", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 10, NOW, {
      backfilled: false,
    });
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake, LA);
    expect(timeState(fake)?.legacyTimeZone).toBe(LA);
    expect(practiceDays(fake)[0]?.count).toBe(1);
  });

  it("copies every legacy day when nothing is stamped", async () => {
    const fake = createFakeConvexCtx();
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 4, NOW);
    await startAndDrain(fake, NY);
    expect(practiceDays(fake)).toEqual([
      {
        localDate: zonedDateKey(NOW - DAY_MS, NY),
        count: 4,
        accuracySum: 360,
        accuracyCount: 4,
      },
    ]);
    expect(fake.scheduled).toHaveLength(0);
  });
});

describe("reviewActivity after backfill", () => {
  it("reads userPracticeDays once practiceBackfilledAt is set", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await countPracticeDay(fake.ctx, USER, zonedDateKey(NOW, NY), {
      accuracy: 80,
      mode: "review",
      stage: 3,
    });
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      legacyTimeZone: NY,
      practiceBackfilledAt: NOW,
      updatedAt: NOW,
    });

    const activity = (await handlerOf(reviewActivity)(fake.ctx, {
      now: NOW,
      timeZone: NY,
      heatmapDays: 3,
      trendDays: 3,
    })) as {
      heatmap: Array<{ dayStart: number; count: number }>;
      trend: Array<{ average: number | null; count: number }>;
    };
    expect(activity.heatmap.map((d) => d.count)).toEqual([0, 0, 1]);
    expect(activity.heatmap[2]?.dayStart).toBe(startOfZonedDay(NOW, NY));
    expect(activity.trend[2]).toEqual({
      dayStart: startOfZonedDay(NOW, NY),
      average: 80,
      count: 1,
    });
  });
});

describe("preview seed reset", () => {
  it("drops practice days and backfill fields, then a new scan rebuilds", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      legacyTimeZone: LA,
      practiceBackfill: {
        table: "verseMemoryReviews",
        cursor: "x",
        from: 1,
      },
      practiceBackfilledAt: NOW,
      updatedAt: NOW,
    });
    await countPracticeDay(fake.ctx, USER, "2026-01-01", {
      accuracy: 90,
      mode: "review",
      stage: 3,
    });

    await clearPracticeBackfillState(fake.ctx, USER);
    const state = timeState(fake);
    expect(state?.lastTimeZone).toBe(NY);
    expect(state?.legacyTimeZone).toBeUndefined();
    expect(state?.practiceBackfill).toBeUndefined();
    expect(state?.practiceBackfilledAt).toBeUndefined();
    expect(practiceDays(fake)).toEqual([]);

    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake, state?.lastTimeZone);
    expect(timeState(fake)?.legacyTimeZone).toBe(NY);
    expect(practiceDays(fake)[0]?.count).toBe(1);
  });
});

const backfillHandler = handlerOf(backfillPracticeDays);
const checkHandler = handlerOf(checkPracticeBackfill);
const continueHandler = handlerOf(continuePracticeBackfill);

async function insertUser(
  fake: ReturnType<typeof createFakeConvexCtx>,
): Promise<Id<"users">> {
  return await fake.ctx.db.insert("users", {});
}

function timeStateFor(
  fake: ReturnType<typeof createFakeConvexCtx>,
  userId: Id<"users">,
) {
  return fake.rows("userTimeState").find((row) => row.userId === userId) as
    Doc<"userTimeState"> | undefined;
}

function practiceDaysFor(
  fake: ReturnType<typeof createFakeConvexCtx>,
  userId: Id<"users">,
) {
  return fake
    .rows("userPracticeDays")
    .filter((row) => row.userId === userId)
    .map((row) => ({
      localDate: row.localDate as string,
      count: row.count as number,
    }))
    .sort((a, b) => a.localDate.localeCompare(b.localDate));
}

type PracticeBackfillResult = {
  totals: {
    scanned: number;
    started: number;
    skipped: number;
    skippedNoZone: number;
  };
  isDone: boolean;
  continueCursor: string | null;
};

async function drainMigration(
  fake: ReturnType<typeof createFakeConvexCtx>,
  last: PracticeBackfillResult | undefined = undefined,
): Promise<PracticeBackfillResult | undefined> {
  let result = last;
  while (fake.scheduled.length > 0) {
    const job = fake.scheduled.shift() as [
      number,
      Parameters<typeof getFunctionName>[0],
      object,
    ];
    const name = getFunctionName(job[1]);
    if (name === "serverClock:continuePracticeBackfill") {
      await continueHandler(fake.ctx, job[2]);
    } else if (name === "migrations:backfillPracticeDays") {
      result = (await backfillHandler(
        fake.ctx,
        job[2],
      )) as PracticeBackfillResult;
    } else {
      throw new Error(`unexpected scheduled ${name}`);
    }
  }
  return result;
}

async function runBackfill(fake: ReturnType<typeof createFakeConvexCtx>) {
  const first = (await backfillHandler(fake.ctx, {})) as PracticeBackfillResult;
  return (await drainMigration(fake, first)) ?? first;
}

describe("backfillPracticeDays migration", () => {
  it("skips already-backfilled users and is a no-op on rerun", async () => {
    const fake = createFakeConvexCtx();
    const done = await insertUser(fake);
    const pending = await insertUser(fake);
    await fake.ctx.db.insert("userTimeState", {
      userId: done,
      lastTimeZone: NY,
      legacyTimeZone: NY,
      practiceBackfilledAt: NOW,
      updatedAt: NOW,
    });
    await countPracticeDay(fake.ctx, done, zonedDateKey(NOW, NY), {
      accuracy: 90,
      mode: "review",
      stage: 3,
    });
    await fake.ctx.db.insert("userTimeState", {
      userId: pending,
      lastTimeZone: NY,
      updatedAt: NOW,
    });
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId: pending, createdAt: NOW - DAY_MS }),
    );

    const first = await runBackfill(fake);
    expect(first.totals).toEqual({
      scanned: 2,
      started: 1,
      skipped: 1,
      skippedNoZone: 0,
    });
    const doneDays = practiceDaysFor(fake, done);
    const pendingDays = practiceDaysFor(fake, pending);
    expect(timeStateFor(fake, pending)?.practiceBackfilledAt).toBeDefined();

    const second = await runBackfill(fake);
    expect(second.totals).toEqual({
      scanned: 2,
      started: 0,
      skipped: 2,
      skippedNoZone: 0,
    });
    expect(practiceDaysFor(fake, done)).toEqual(doneDays);
    expect(practiceDaysFor(fake, pending)).toEqual(pendingDays);
  });

  it("keeps a removed passage's days for a dormant user", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    const removedAt = NOW - 5 * DAY_MS;
    await seedLegacyDay(fake, NY, removedAt, 2, NOW, undefined, userId);

    await runBackfill(fake);

    expect(timeStateFor(fake, userId)?.legacyTimeZone).toBe(NY);
    expect(practiceDaysFor(fake, userId)).toEqual([
      { localDate: zonedDateKey(removedAt, NY), count: 2 },
    ]);
  });

  it("takes the legacy zone from old totals, not UTC", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 3, NOW, undefined, userId);

    await runBackfill(fake);

    expect(timeStateFor(fake, userId)?.legacyTimeZone).toBe(NY);
    expect(timeStateFor(fake, userId)?.legacyTimeZone).not.toBe("UTC");
  });

  it("saves the legacy zone as last-known so a later no-zone save uses NY", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 3, NOW, undefined, userId);

    await runBackfill(fake);

    expect(timeStateFor(fake, userId)?.lastTimeZone).toBe(NY);
    expect(timeStateFor(fake, userId)?.lastTimeZone).not.toBe("UTC");

    // 2026-07-13 03:00 UTC is still 2026-07-12 in America/New_York.
    const saveAt = Date.parse("2026-07-13T03:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(saveAt);
    try {
      const stamp = await stampFor(fake.ctx, userId, {});
      expect(stamp.timeZone).toBe(NY);
      expect(stamp.localDate).toBe(zonedDateKey(saveAt, NY));
      expect(stamp.localDate).not.toBe(zonedDateKey(saveAt, "UTC"));
      await insertVerseMemoryReview(
        fake.ctx,
        undefined,
        review(2, {
          userId,
          createdAt: saveAt,
          localDate: stamp.localDate,
          timeZone: stamp.timeZone,
        }),
      );
    } finally {
      vi.useRealTimers();
    }

    const nyDate = zonedDateKey(saveAt, NY);
    expect(
      practiceDaysFor(fake, userId).find((row) => row.localDate === nyDate),
    ).toEqual({ localDate: nyDate, count: 1 });
    expect(
      practiceDaysFor(fake, userId).find(
        (row) => row.localDate === zonedDateKey(saveAt, "UTC"),
      ),
    ).toBeUndefined();
  });

  it("skips a user with no totals and no zone, and a rerun stays a no-op", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId, createdAt: NOW - DAY_MS }),
    );

    const first = await runBackfill(fake);
    expect(first.totals).toEqual({
      scanned: 1,
      started: 0,
      skipped: 0,
      skippedNoZone: 1,
    });
    expect(timeStateFor(fake, userId)?.practiceBackfilledAt).toBeUndefined();
    expect(practiceDaysFor(fake, userId)).toEqual([]);

    const second = await runBackfill(fake);
    expect(second.totals).toEqual({
      scanned: 1,
      started: 0,
      skipped: 0,
      skippedNoZone: 1,
    });
    expect(timeStateFor(fake, userId)).toBeUndefined();
    expect(practiceDaysFor(fake, userId)).toEqual([]);
  });

  it("continues across user pages", async () => {
    const fake = createFakeConvexCtx();
    const users = [
      await insertUser(fake),
      await insertUser(fake),
      await insertUser(fake),
    ];
    for (const userId of users) {
      await fake.ctx.db.insert("userTimeState", {
        userId,
        lastTimeZone: NY,
        updatedAt: NOW,
      });
      await fake.ctx.db.insert(
        "verseMemoryReviews",
        review(1, { userId, createdAt: NOW - DAY_MS }),
      );
    }

    const first = (await backfillHandler(fake.ctx, { batchSize: 1 })) as {
      totals: { scanned: number };
      isDone: boolean;
      continueCursor: string | null;
    };
    expect(first.isDone).toBe(false);
    expect(first.totals.scanned).toBe(1);
    expect(first.continueCursor).toBeTruthy();
    await drainMigration(fake);

    for (const userId of users) {
      expect(timeStateFor(fake, userId)?.practiceBackfilledAt).toBeDefined();
    }
  });

  it("checkPracticeBackfill counts before and after", async () => {
    const fake = createFakeConvexCtx();
    const withTotals = await insertUser(fake);
    const noZone = await insertUser(fake);
    await seedLegacyDay(fake, NY, NOW - DAY_MS, 1, NOW, undefined, withTotals);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId: noZone, createdAt: NOW - DAY_MS }),
    );

    const before = (await checkHandler(fake.ctx, {})) as {
      usersScanned: number;
      notBackfilled: number;
      notBackfilledWithLegacyTotals: number;
      skippedNoZone: number;
      isDone: boolean;
    };
    expect(before).toMatchObject({
      usersScanned: 2,
      notBackfilled: 2,
      notBackfilledWithLegacyTotals: 1,
      skippedNoZone: 1,
      isDone: true,
    });

    await runBackfill(fake);

    const after = (await checkHandler(fake.ctx, {})) as {
      notBackfilled: number;
      notBackfilledWithLegacyTotals: number;
      skippedNoZone: number;
      isDone: boolean;
    };
    expect(after).toMatchObject({
      notBackfilled: 1,
      notBackfilledWithLegacyTotals: 0,
      skippedNoZone: 1,
      isDone: true,
    });
  });
});
