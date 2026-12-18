import { describe, expect, it, vi } from "vitest";
import { getFunctionName } from "convex/server";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  clearPracticeBackfillState,
  runPracticeBackfillStep,
  startPracticeBackfill,
} from "../../convex/lib/practiceBackfill";
import { insertVerseMemoryReview } from "../../convex/lib/reviewActivityDays";
import { countPracticeDay } from "../../convex/lib/dayStamp";
import { loadYearNotes } from "../../convex/lib/yearInReview";
import {
  backfillPracticeDays,
  checkPracticeBackfill,
} from "../../convex/migrations";
import { checkIn, continuePracticeBackfill } from "../../convex/serverClock";
import { reviewActivity } from "../../convex/verseMemory";
import { startOfZonedDay, zonedDateKey } from "./day-time";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { DAY_MS } from "./memory-scheduler";
import { zonedYearRange } from "./year-in-review/year-range";

const USER = "users:u" as Id<"users">;
const NY = "America/New_York";
const LA = "America/Los_Angeles";
const NOW = Date.parse("2026-07-12T16:00:00.000Z");
const UTC_EDGE = Date.parse("2026-07-13T03:00:00.000Z");
const NEXT = "nextStep" as never;
const DEVICE = "device-1";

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

async function startAndDrain(fake: ReturnType<typeof createFakeConvexCtx>) {
  await startPracticeBackfill(fake.ctx, USER, NEXT);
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

describe("practice backfill", () => {
  it("dates unstamped tries in UTC and sets lastTimeZone to UTC", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: UTC_EDGE }),
    );

    await startAndDrain(fake);

    const state = timeState(fake);
    expect(state?.legacyTimeZone).toBe("UTC");
    expect(state?.lastTimeZone).toBe("UTC");
    expect(state?.practiceBackfilledAt).toBeDefined();
    expect(practiceDays(fake)).toEqual([
      {
        localDate: zonedDateKey(UTC_EDGE, "UTC"),
        count: 1,
        accuracySum: 90,
        accuracyCount: 1,
      },
    ]);
    expect(zonedDateKey(UTC_EDGE, "UTC")).not.toBe(zonedDateKey(UTC_EDGE, NY));
  });

  it("keeps an existing lastTimeZone and still dates unstamped tries in UTC", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      updatedAt: NOW,
    });
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: UTC_EDGE }),
    );

    await startAndDrain(fake);

    expect(timeState(fake)?.lastTimeZone).toBe(NY);
    expect(timeState(fake)?.legacyTimeZone).toBe("UTC");
    expect(practiceDays(fake)[0]?.localDate).toBe(
      zonedDateKey(UTC_EDGE, "UTC"),
    );
  });

  it("is idempotent: a second run adds nothing", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );
    await startAndDrain(fake);
    const once = practiceDays(fake);
    await startAndDrain(fake);
    await runPracticeBackfillStep(fake.ctx, USER, NEXT);
    expect(practiceDays(fake)).toEqual(once);
  });

  it("counts a stamped try already written live exactly once", async () => {
    const fake = createFakeConvexCtx();
    const oldAt = NOW - 2 * DAY_MS;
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

    await startPracticeBackfill(fake.ctx, USER, NEXT);
    const midDate = zonedDateKey(NOW, NY);
    await insertVerseMemoryReview(
      fake.ctx,
      NY,
      review(3, { createdAt: NOW, localDate: midDate, timeZone: NY }),
    );
    await drain(fake);

    const today = practiceDays(fake).find((day) => day.localDate === midDate);
    expect(today?.count).toBe(2);
    const oldDate = zonedDateKey(oldAt, "UTC");
    expect(
      practiceDays(fake).find((day) => day.localDate === oldDate)?.count,
    ).toBe(1);
  });
});

describe("reviewActivity after backfill", () => {
  it("reads userPracticeDays for a user without practiceBackfilledAt", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await countPracticeDay(fake.ctx, USER, zonedDateKey(NOW, NY), {
      accuracy: 80,
      mode: "review",
      stage: 3,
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
    await startAndDrain(fake);
    expect(timeState(fake)?.legacyTimeZone).toBe("UTC");
    expect(timeState(fake)?.lastTimeZone).toBe(NY);
    expect(practiceDays(fake)[0]?.count).toBe(1);
  });
});

const backfillHandler = handlerOf(backfillPracticeDays);
const checkHandler = handlerOf(checkPracticeBackfill);
const continueHandler = handlerOf(continuePracticeBackfill);
const checkInHandler = handlerOf(checkIn);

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
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId: pending, createdAt: NOW - DAY_MS }),
    );

    const first = await runBackfill(fake);
    expect(first.totals).toEqual({
      scanned: 2,
      started: 1,
      skipped: 1,
    });
    const doneDays = practiceDaysFor(fake, done);
    const pendingDays = practiceDaysFor(fake, pending);
    expect(timeStateFor(fake, pending)?.practiceBackfilledAt).toBeDefined();
    expect(timeStateFor(fake, pending)?.legacyTimeZone).toBe("UTC");

    const second = await runBackfill(fake);
    expect(second.totals).toEqual({
      scanned: 2,
      started: 0,
      skipped: 2,
    });
    expect(practiceDaysFor(fake, done)).toEqual(doneDays);
    expect(practiceDaysFor(fake, pending)).toEqual(pendingDays);
  });

  it("marks an empty account done with no legacy zone", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);

    await runBackfill(fake);

    const state = timeStateFor(fake, userId);
    expect(state?.practiceBackfilledAt).toBeDefined();
    expect(state?.legacyTimeZone).toBeUndefined();
    expect(state?.lastTimeZone).toBeUndefined();
    expect(practiceDaysFor(fake, userId)).toEqual([]);
  });

  it("marks a notes/highlights-only account done so Year in Review uses the device zone", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    const createdAt = Date.parse("2027-01-01T07:30:00.000Z");
    await fake.ctx.db.insert("notes", {
      userId,
      content: "unstamped",
      tags: [],
      createdAt,
      updatedAt: createdAt,
    });
    await fake.ctx.db.insert("highlights", {
      userId,
      book: "John",
      chapter: 3,
      verse: 16,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      createdAt,
    });

    await runBackfill(fake);

    const state = timeStateFor(fake, userId);
    expect(state?.practiceBackfilledAt).toBeDefined();
    expect(state?.legacyTimeZone).toBeUndefined();
    expect(state?.lastTimeZone).toBeUndefined();
    expect(practiceDaysFor(fake, userId)).toEqual([]);

    const notesInLa = await loadYearNotes(fake.ctx, userId, {
      year: 2026,
      viewerZone: LA,
      range: zonedYearRange(2026, LA),
    });
    const notesInNy = await loadYearNotes(fake.ctx, userId, {
      year: 2026,
      viewerZone: NY,
      range: zonedYearRange(2026, NY),
    });
    expect(notesInLa).toEqual([
      expect.objectContaining({
        createdAt,
        localDate: "2026-12-31",
        timeZone: LA,
      }),
    ]);
    expect(notesInNy).toEqual([]);
  });

  it("nudges an in-progress step chain and does not restart it", async () => {
    const fake = createFakeConvexCtx();
    const userId = await insertUser(fake);
    await fake.ctx.db.insert("userTimeState", {
      userId,
      lastTimeZone: NY,
      legacyTimeZone: NY,
      practiceBackfill: {
        table: "verseMemoryReviews",
        cursor: null,
        from: 0,
      },
      updatedAt: NOW,
    });
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId, createdAt: NOW - DAY_MS }),
    );

    await runBackfill(fake);

    expect(timeStateFor(fake, userId)?.legacyTimeZone).toBe(NY);
    expect(timeStateFor(fake, userId)?.practiceBackfilledAt).toBeDefined();
    expect(practiceDaysFor(fake, userId)).toEqual([
      { localDate: zonedDateKey(NOW - DAY_MS, NY), count: 1 },
    ]);
  });

  it("continues across user pages", async () => {
    const fake = createFakeConvexCtx();
    const users = [
      await insertUser(fake),
      await insertUser(fake),
      await insertUser(fake),
    ];
    for (const userId of users) {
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
    const withLogs = await insertUser(fake);
    await insertUser(fake);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { userId: withLogs, createdAt: NOW - DAY_MS }),
    );

    const before = (await checkHandler(fake.ctx, {})) as {
      usersScanned: number;
      notBackfilled: number;
      notBackfilledWithPracticeLogs: number;
      isDone: boolean;
    };
    expect(before).toMatchObject({
      usersScanned: 2,
      notBackfilled: 2,
      notBackfilledWithPracticeLogs: 1,
      isDone: true,
    });

    await runBackfill(fake);

    const after = (await checkHandler(fake.ctx, {})) as {
      notBackfilled: number;
      notBackfilledWithPracticeLogs: number;
      isDone: boolean;
    };
    expect(after).toMatchObject({
      notBackfilled: 0,
      notBackfilledWithPracticeLogs: 0,
      isDone: true,
    });
  });
});

describe("serverClock.checkIn", () => {
  it("starts no practice backfill", async () => {
    const fake = withAuth(createFakeConvexCtx());
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    await fake.ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: NOW - DAY_MS }),
    );

    await checkInHandler(fake.ctx, { deviceId: DEVICE, timeZone: NY });

    expect(fake.scheduled).toEqual([]);
    expect(timeState(fake)?.practiceBackfilledAt).toBeUndefined();
    expect(timeState(fake)?.practiceBackfill).toBeUndefined();
    expect(timeState(fake)?.legacyTimeZone).toBeUndefined();
    expect(practiceDays(fake)).toEqual([]);
    vi.restoreAllMocks();
  });
});
