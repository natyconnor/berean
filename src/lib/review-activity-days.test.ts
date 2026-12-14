import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { applyHeldPassageById } from "../../convex/lib/heldPassageAttempts";
import { insertPassageReview } from "../../convex/lib/passageMemory";
import {
  ensureReviewActivityDays,
  insertVerseMemoryReview,
  runRecountStep,
  type RecountStepRef,
} from "../../convex/lib/reviewActivityDays";
import { startOver } from "../../convex/passageMemory";
import { reviewActivity } from "../../convex/verseMemory";
import { computeStreak, overallAccuracy } from "./dashboard-buckets";
import { startOfZonedDay } from "./day-time";
import { DAY_MS } from "./memory-scheduler";
import { practicedDaysIn } from "./streak-copy";

const NEXT_STEP = "nextStep" as unknown as RecountStepRef;
type StepArgs = { userId: Id<"users">; timeZone: string; startedAt: number };

/**
 * Just enough of Convex's `ctx` for these helpers: equality/range filters,
 * `paginate` in index order (`createdAt`, then creation), and a scheduler
 * whose recount steps the test runs by hand.
 */
function fakeCtx() {
  type Row = Record<string, unknown> & { _id: string; _creationTime: number };
  const tables = new Map<string, Map<string, Row>>();
  const scheduled: StepArgs[] = [];
  let nextId = 0;
  const table = (name: string): Map<string, Row> => {
    let rows = tables.get(name);
    if (!rows) {
      rows = new Map<string, Row>();
      tables.set(name, rows);
    }
    return rows;
  };
  const tableOf = (id: string) => id.split(":")[0] ?? "";
  const sortKey = (row: Row) => [row.createdAt as number, row._creationTime];
  const after = (row: Row, cursor: string) => {
    const [createdAt, creation] = JSON.parse(cursor) as number[];
    const [rowCreatedAt, rowCreation] = sortKey(row);
    return (
      rowCreatedAt > createdAt ||
      (rowCreatedAt === createdAt && rowCreation > creation)
    );
  };
  const db = {
    get: (id: string) => Promise.resolve(table(tableOf(id)).get(id) ?? null),
    insert: (name: string, doc: Record<string, unknown>) => {
      const _id = `${name}:${nextId++}`;
      table(name).set(_id, { ...doc, _id, _creationTime: nextId });
      return Promise.resolve(_id);
    },
    patch: (id: string, patch: Record<string, unknown>) => {
      const row = table(tableOf(id)).get(id);
      if (!row) return Promise.reject(new Error(`missing ${id}`));
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined) delete row[key];
        else row[key] = value;
      }
      return Promise.resolve();
    },
    delete: (id: string) => {
      table(tableOf(id)).delete(id);
      return Promise.resolve();
    },
    query: (name: string) => {
      const tests: Array<(row: Row) => boolean> = [];
      const range = {
        eq: (field: string, value: unknown) => {
          tests.push((row) => row[field] === value);
          return range;
        },
        gte: (field: string, value: number) => {
          tests.push((row) => (row[field] as number) >= value);
          return range;
        },
      };
      const rows = () =>
        [...table(name).values()].filter((row) => tests.every((t) => t(row)));
      const chain = {
        withIndex: (_index: string, build?: (q: typeof range) => unknown) => {
          build?.(range);
          return chain;
        },
        first: () => Promise.resolve(rows()[0] ?? null),
        unique: () => Promise.resolve(rows()[0] ?? null),
        take: (count: number) => Promise.resolve(rows().slice(0, count)),
        collect: () => Promise.resolve(rows()),
        paginate: (opts: { numItems: number; cursor: string | null }) => {
          const { cursor, numItems } = opts;
          const rest = rows()
            .sort((a, b) => {
              const [ac, an] = sortKey(a);
              const [bc, bn] = sortKey(b);
              return ac - bc || an - bn;
            })
            .filter((row) => cursor === null || after(row, cursor));
          const page = rest.slice(0, numItems);
          const last = page[page.length - 1];
          return Promise.resolve({
            page,
            isDone: rest.length <= numItems,
            continueCursor: last ? JSON.stringify(sortKey(last)) : cursor,
          });
        },
      };
      return chain;
    },
  };
  const auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
  };
  const scheduler = {
    runAfter: (_delay: number, _fn: unknown, args: StepArgs) => {
      scheduled.push(args);
      return Promise.resolve();
    },
  };
  const ctx = { db, auth, scheduler } as unknown as MutationCtx;

  /** Run the next scheduled recount step; false when none is queued. */
  async function step(): Promise<boolean> {
    const args = scheduled.shift();
    if (!args) return false;
    await runRecountStep(
      ctx,
      args.userId,
      args.timeZone,
      args.startedAt,
      NEXT_STEP,
    );
    return true;
  }
  async function drain(): Promise<void> {
    while (await step()) {
      // Each step queues the next until the recount is done.
    }
  }
  const state = () =>
    rows("userMemoryReviewDayState")[0] as
      Doc<"userMemoryReviewDayState"> | undefined;
  const rows = (name: string) => [...table(name).values()];

  return {
    ctx,
    rows,
    state,
    step,
    /** The dashboard's ensure call, then every step it queues. */
    ensure: async (now: number) => {
      await ensureReviewActivityDays(ctx, USER, TZ, now, NEXT_STEP);
      await drain();
    },
    /** Throw the totals away and count every log again from scratch. */
    recount: async (now: number) => {
      for (const row of rows("userMemoryReviewDayState")) {
        await db.delete(row._id);
      }
      await ensureReviewActivityDays(ctx, USER, TZ, now, NEXT_STEP);
      await drain();
    },
  };
}

const NOW = 1_700_000_000_000;
const TZ = "America/New_York";
const USER = "users:u" as Id<"users">;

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

/** Day totals with the row ids stripped, in day order. */
function dayTotals(rows: (name: string) => Array<Record<string, unknown>>) {
  return rows("userMemoryReviewDays")
    .map(({ dayStart, count, accuracySum, accuracyCount }) => ({
      dayStart,
      count,
      accuracySum,
      accuracyCount,
    }))
    .sort((a, b) => (a.dayStart as number) - (b.dayStart as number));
}

const dayCounts = (rows: (name: string) => Array<Record<string, unknown>>) =>
  dayTotals(rows).map((day) => day.count);

describe("insertVerseMemoryReview", () => {
  it("keeps the running day totals equal to a recount from the logs", async () => {
    const { ctx, rows, ensure, recount } = fakeCtx();
    await ensure(NOW - DAY_MS);

    // A unified pack review logs one row per member, all at the same instant.
    await insertVerseMemoryReview(ctx, TZ, review(1));
    await insertVerseMemoryReview(
      ctx,
      TZ,
      review(2, { quality: "close", accuracy: 70 }),
    );
    await insertVerseMemoryReview(
      ctx,
      TZ,
      review(3, { createdAt: NOW - DAY_MS }),
    );

    const running = dayTotals(rows);
    expect(running.map((day) => day.count)).toEqual([1, 2]);
    expect(rows("verseMemoryReviews")).toHaveLength(3);

    await recount(NOW);
    expect(dayTotals(rows)).toEqual(running);
  });

  it("logs the review but leaves the totals to the next recount without a time zone", async () => {
    const { ctx, rows, ensure } = fakeCtx();
    await ensure(NOW);

    await insertVerseMemoryReview(ctx, undefined, review(1));

    expect(rows("verseMemoryReviews")).toHaveLength(1);
    expect(rows("userMemoryReviewDays")).toEqual([]);
  });
});

type Activity = {
  heatmap: Array<{ dayStart: number; count: number }>;
  trend: Array<{ dayStart: number; average: number | null; count: number }>;
};
type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;

/** What Memory home, Today and Progress all read their streak from. */
async function activityAt(ctx: MutationCtx, now = NOW): Promise<Activity> {
  return (await handlerOf(reviewActivity)(ctx, {
    now,
    timeZone: TZ,
  })) as Activity;
}

const heatmapCounts = (activity: Activity) =>
  activity.heatmap.map((day) => day.count);

/** A Memorized passage due a day before {@link NOW}, on its own pack. */
async function seedPassage(ctx: MutationCtx) {
  // `requireOwnedPack` reads only the owner.
  const packId = await ctx.db.insert("packs", { userId: USER } as never);
  const id = await ctx.db.insert("passageMemory", {
    userId: USER,
    packId,
    status: "reviewing",
    pieces: [
      {
        index: 0,
        book: "Psalms",
        chapter: 13,
        startVerse: 1,
        endVerse: 2,
        sectionIndex: 0,
        attachment: "solid",
        learnStage: 3,
        stageReps: 0,
      },
    ],
    addsOnDay: 0,
    ease: 2.3,
    intervalDays: 2,
    dueAt: NOW - DAY_MS,
    consecutiveCorrect: 4,
    lapses: 0,
    stageReps: 0,
    createdAt: NOW - 30 * DAY_MS,
    updatedAt: NOW - 30 * DAY_MS,
  });
  return (await ctx.db.get(id)) as Doc<"passageMemory">;
}

function passageTry(
  passage: Doc<"passageMemory">,
  overrides: Partial<Parameters<typeof insertPassageReview>[1]> = {},
): Parameters<typeof insertPassageReview>[1] {
  return {
    userId: USER,
    packId: passage.packId,
    passageMemoryId: passage._id,
    kind: "review",
    quality: "close",
    accuracy: 40,
    now: NOW,
    timeZone: TZ,
    ...overrides,
  };
}

/** A past passage try, logged before passage tries were counted. */
async function oldPassageLog(
  ctx: MutationCtx,
  passage: Doc<"passageMemory">,
  createdAt: number,
) {
  await ctx.db.insert("passageReviews", {
    userId: USER,
    packId: passage.packId,
    passageMemoryId: passage._id,
    kind: "review",
    quality: "close",
    accuracy: 40,
    createdAt,
  });
}

describe("passage tries count as practice (#513)", () => {
  it.each([
    ["the stored day totals", true],
    ["the log scan before they are built", false],
  ])(
    "counts a passage-only day in %s, more for more tries (AC1)",
    async (_label, built) => {
      const { ctx, ensure } = fakeCtx();
      if (built) await ensure(NOW - DAY_MS);
      const passage = await seedPassage(ctx);

      await insertPassageReview(
        ctx,
        passageTry(passage, { kind: "rope", now: NOW - DAY_MS }),
      );
      for (const kind of ["frontier", "repair", "review"] as const) {
        await insertPassageReview(ctx, passageTry(passage, { kind }));
      }

      const counts = heatmapCounts(await activityAt(ctx));
      expect(counts.slice(-3)).toEqual([0, 1, 3]);
      expect(practicedDaysIn(counts)).toBe(2);
    },
  );

  it("keeps a streak going from verses yesterday to a passage today (AC2)", async () => {
    const { ctx, ensure } = fakeCtx();
    await ensure(NOW - DAY_MS);
    const passage = await seedPassage(ctx);

    await insertVerseMemoryReview(
      ctx,
      TZ,
      review(1, { createdAt: NOW - DAY_MS }),
    );
    expect(computeStreak(heatmapCounts(await activityAt(ctx)))).toEqual({
      days: 1,
      atRisk: true,
    });

    await insertPassageReview(ctx, passageTry(passage));
    expect(computeStreak(heatmapCounts(await activityAt(ctx)))).toEqual({
      days: 2,
      atRisk: false,
    });
  });

  it.each([
    ["the stored day totals", true],
    ["the log scan before they are built", false],
  ])("leaves accuracy unchanged in %s (AC3)", async (_label, built) => {
    const verseOnly = fakeCtx();
    const mixed = fakeCtx();
    for (const { ctx, ensure } of [verseOnly, mixed]) {
      if (built) await ensure(NOW - DAY_MS);
      await insertVerseMemoryReview(ctx, TZ, review(1, { accuracy: 90 }));
      await insertVerseMemoryReview(
        ctx,
        TZ,
        review(2, { accuracy: 60, createdAt: NOW - DAY_MS }),
      );
    }
    const passage = await seedPassage(mixed.ctx);
    await insertPassageReview(mixed.ctx, passageTry(passage, { accuracy: 10 }));
    await insertPassageReview(
      mixed.ctx,
      passageTry(passage, { kind: "frontier", now: NOW - 2 * DAY_MS }),
    );

    const before = await activityAt(verseOnly.ctx);
    const after = await activityAt(mixed.ctx);
    expect(after.trend).toEqual(before.trend);
    expect(overallAccuracy(after.trend)).toBe(75);
    expect(heatmapCounts(after).slice(-3)).toEqual([1, 1, 2]);
  });

  it("still counts passage tries from before a Start over (AC4, F9)", async () => {
    const { ctx, rows, ensure, recount } = fakeCtx();
    await ensure(NOW - DAY_MS);
    const passage = await seedPassage(ctx);
    await insertPassageReview(ctx, passageTry(passage, { now: NOW - DAY_MS }));

    await handlerOf(startOver)(ctx, {
      packId: passage.packId,
      now: NOW,
      tzOffsetMinutes: 300,
    });
    expect(rows("passageMemory")[0]?.startedOverAt).toBe(NOW);

    expect(heatmapCounts(await activityAt(ctx)).slice(-2)).toEqual([1, 0]);
    await recount(NOW);
    expect(heatmapCounts(await activityAt(ctx)).slice(-2)).toEqual([1, 0]);
  });

  it("recounts a verse-only account once, filling in past passage days (AC5)", async () => {
    const { ctx, rows, state, ensure } = fakeCtx();
    const passage = await seedPassage(ctx);
    // Built before #513: a verse day and a passage day in the logs, only the
    // verse day in the totals, and no version on the state row.
    const verseAt = NOW - 3 * DAY_MS;
    await ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: verseAt }),
    );
    await oldPassageLog(ctx, passage, NOW - 2 * DAY_MS);
    await ctx.db.insert("userMemoryReviewDays", {
      userId: USER,
      timeZone: TZ,
      dayStart: startOfZonedDay(verseAt, TZ),
      count: 1,
      accuracySum: 90,
      accuracyCount: 1,
    });
    await ctx.db.insert("userMemoryReviewDayState", {
      userId: USER,
      timeZone: TZ,
      backfilled: true,
      updatedAt: NOW - DAY_MS,
    });

    // A save on the old state waits for the recount instead of adding to it.
    await insertPassageReview(ctx, passageTry(passage));
    expect(dayCounts(rows)).toEqual([1]);
    // Until then the dashboard reads the logs, passage days included.
    expect(heatmapCounts(await activityAt(ctx)).slice(-4)).toEqual([
      1, 1, 0, 1,
    ]);

    await ensure(NOW);
    expect(dayCounts(rows)).toEqual([1, 1, 1]);
    expect(state()).toMatchObject({ backfilled: true, version: 2 });
    expect(state()?.recount).toBeUndefined();
    expect(heatmapCounts(await activityAt(ctx)).slice(-4)).toEqual([
      1, 1, 0, 1,
    ]);

    const builtIds = rows("userMemoryReviewDays").map((day) => day._id);
    await ensure(NOW);
    expect(rows("userMemoryReviewDays").map((day) => day._id)).toEqual(
      builtIds,
    );
  });

  it("keeps running totals equal to a recount with verse and passage tries on one day", async () => {
    const { ctx, rows, ensure, recount } = fakeCtx();
    await ensure(NOW - DAY_MS);
    const passage = await seedPassage(ctx);

    await insertVerseMemoryReview(ctx, TZ, review(1));
    // A refresher First letters hold on a verse never counts.
    await insertVerseMemoryReview(ctx, TZ, review(2, { holdSchedule: true }));
    await insertPassageReview(ctx, passageTry(passage, { kind: "frontier" }));
    await insertPassageReview(ctx, passageTry(passage, { kind: "rope" }));
    await insertPassageReview(
      ctx,
      passageTry(passage, { kind: "repair", now: NOW - DAY_MS }),
    );
    // A held passage miss counts once, when it is applied.
    const heldId = await ctx.db.insert("heldPassageAttempts", {
      userId: USER,
      packId: passage.packId,
      passageMemoryId: passage._id,
      quality: "close",
      accuracy: 40,
      verseScores: [],
      attemptedAt: NOW + 1,
      tzOffsetMinutes: 300,
      timeZone: TZ,
    });
    expect(dayCounts(rows)).toEqual([1, 3]);
    await applyHeldPassageById(ctx, heldId, USER);
    await applyHeldPassageById(ctx, heldId, USER);

    const running = dayTotals(rows);
    expect(running).toEqual([
      expect.objectContaining({ count: 1, accuracyCount: 0 }),
      expect.objectContaining({ count: 4, accuracySum: 90, accuracyCount: 1 }),
    ]);
    expect(rows("passageReviews")).toHaveLength(4);

    await recount(NOW + 1);
    expect(dayTotals(rows)).toEqual(running);
  });
});

describe("recounting the day totals", () => {
  /** `perDay` old verse logs on each of the `days` days before {@link NOW}. */
  async function oldVerseLogs(ctx: MutationCtx, days: number, perDay: number) {
    for (let day = 1; day <= days; day += 1) {
      for (let i = 0; i < perDay; i += 1) {
        await ctx.db.insert(
          "verseMemoryReviews",
          review(i, { createdAt: NOW - day * DAY_MS + i }),
        );
      }
    }
  }

  it("counts every log in batches, with no cap", async () => {
    const { ctx, rows, state, step } = fakeCtx();
    const passage = await seedPassage(ctx);
    await oldVerseLogs(ctx, 3, 2000);
    for (let i = 0; i < 1500; i += 1) {
      await oldPassageLog(ctx, passage, NOW - 4 * DAY_MS + i);
    }

    // The first batch runs in the ensure call itself.
    await ensureReviewActivityDays(ctx, USER, TZ, NOW, NEXT_STEP);
    expect(state()?.backfilled).toBe(false);
    let steps = 1;
    while (await step()) steps += 1;

    expect(steps).toBeGreaterThan(2);
    expect(dayCounts(rows)).toEqual([1500, 2000, 2000, 2000]);
    expect(state()).toMatchObject({ backfilled: true, version: 2 });
    expect(heatmapCounts(await activityAt(ctx)).slice(-5)).toEqual([
      1500, 2000, 2000, 2000, 0,
    ]);
  });

  it("counts a try saved during a recount exactly once", async () => {
    const { ctx, rows, state, step, recount } = fakeCtx();
    const passage = await seedPassage(ctx);
    await oldVerseLogs(ctx, 2, 1500);
    await ensureReviewActivityDays(ctx, USER, TZ, NOW, NEXT_STEP);
    expect(state()?.recount).toMatchObject({ table: "verseMemoryReviews" });

    // Ahead of the recount, and a passage try before it reads passages:
    // the recount counts both.
    await insertVerseMemoryReview(ctx, TZ, review(1));
    await insertPassageReview(ctx, passageTry(passage));
    // Dated before what the recount has read (a held miss applied a day
    // later): the save counts it.
    await insertVerseMemoryReview(
      ctx,
      TZ,
      review(2, { createdAt: NOW - 3 * DAY_MS }),
    );
    while (state()?.recount?.table === "verseMemoryReviews") await step();
    // Verses are done, so a verse try saved now is the save's to count.
    await insertVerseMemoryReview(ctx, TZ, review(3, { createdAt: NOW + 1 }));
    await insertPassageReview(ctx, passageTry(passage, { now: NOW + 2 }));
    while (await step()) {
      // Finish the recount.
    }

    const counted = dayTotals(rows);
    expect(counted.map((day) => day.count)).toEqual([1, 1500, 1500, 4]);
    await recount(NOW + 2);
    expect(dayTotals(rows)).toEqual(counted);
  });

  it("restarts a recount left unfinished, and the old one stops", async () => {
    const { ctx, rows, state, step, recount } = fakeCtx();
    await oldVerseLogs(ctx, 2, 1500);
    await ensureReviewActivityDays(ctx, USER, TZ, NOW, NEXT_STEP);

    // Still running: another ensure leaves it alone.
    await ensureReviewActivityDays(ctx, USER, TZ, NOW + 60_000, NEXT_STEP);
    expect(state()?.recount?.startedAt).toBe(NOW);

    // Ten minutes on, it starts over; the first recount's queued step stops.
    const later = NOW + 10 * 60 * 1000;
    await ensureReviewActivityDays(ctx, USER, TZ, later, NEXT_STEP);
    expect(state()?.recount?.startedAt).toBe(later);
    while (await step()) {
      // Both recounts' queued steps run; only the newer one counts.
    }

    expect(dayCounts(rows)).toEqual([1500, 1500]);
    await recount(later);
    expect(dayCounts(rows)).toEqual([1500, 1500]);
  });
});
