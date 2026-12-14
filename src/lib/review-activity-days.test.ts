import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { applyHeldPassageById } from "../../convex/lib/heldPassageAttempts";
import { insertPassageReview } from "../../convex/lib/passageMemory";
import {
  ensureReviewActivityDays,
  insertVerseMemoryReview,
  rebuildReviewActivityDays,
} from "../../convex/lib/reviewActivityDays";
import { startOver } from "../../convex/passageMemory";
import { reviewActivity } from "../../convex/verseMemory";
import { computeStreak, overallAccuracy } from "./dashboard-buckets";
import { startOfZonedDay } from "./day-time";
import { DAY_MS } from "./memory-scheduler";
import { practicedDaysIn } from "./streak-copy";

/** Just enough of Convex's `ctx` for these helpers: equality/range filters. */
function fakeCtx() {
  type Row = Record<string, unknown> & { _id: string };
  const tables = new Map<string, Map<string, Row>>();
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
      };
      return chain;
    },
  };
  const auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
  };
  return {
    ctx: { db, auth } as unknown as MutationCtx,
    rows: (name: string) => [...table(name).values()],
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

describe("insertVerseMemoryReview", () => {
  it("keeps the running day totals equal to a rebuild from the logs", async () => {
    const { ctx, rows } = fakeCtx();
    await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);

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

    await rebuildReviewActivityDays(ctx, USER, TZ, NOW);
    expect(dayTotals(rows)).toEqual(running);
  });

  it("logs the review but leaves the totals to the next rebuild without a time zone", async () => {
    const { ctx, rows } = fakeCtx();
    await ensureReviewActivityDays(ctx, USER, TZ, NOW);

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

describe("passage tries count as practice (#513)", () => {
  it.each([
    ["the stored day totals", true],
    ["the log scan before they are built", false],
  ])(
    "counts a passage-only day in %s, more for more tries (AC1)",
    async (_label, built) => {
      const { ctx } = fakeCtx();
      if (built) await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);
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
    const { ctx } = fakeCtx();
    await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);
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
    for (const { ctx } of [verseOnly, mixed]) {
      if (built) await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);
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
    const { ctx, rows } = fakeCtx();
    await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);
    const passage = await seedPassage(ctx);
    await insertPassageReview(ctx, passageTry(passage, { now: NOW - DAY_MS }));

    await handlerOf(startOver)(ctx, {
      packId: passage.packId,
      now: NOW,
      tzOffsetMinutes: 300,
    });
    expect(rows("passageMemory")[0]?.startedOverAt).toBe(NOW);

    expect(heatmapCounts(await activityAt(ctx)).slice(-2)).toEqual([1, 0]);
    await rebuildReviewActivityDays(ctx, USER, TZ, NOW);
    expect(heatmapCounts(await activityAt(ctx)).slice(-2)).toEqual([1, 0]);
  });

  it("rebuilds a verse-only account once, filling in past passage days (AC5)", async () => {
    const { ctx, rows } = fakeCtx();
    const passage = await seedPassage(ctx);
    // Built before #513: a verse day and a passage day in the logs, only the
    // verse day in the totals, and no version on the state row.
    const verseAt = NOW - 3 * DAY_MS;
    await ctx.db.insert(
      "verseMemoryReviews",
      review(1, { createdAt: verseAt }),
    );
    await ctx.db.insert("passageReviews", {
      userId: USER,
      packId: passage.packId,
      passageMemoryId: passage._id,
      kind: "review",
      quality: "close",
      accuracy: 40,
      createdAt: NOW - 2 * DAY_MS,
    });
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

    // A save on the old state waits for the rebuild instead of adding to it.
    await insertPassageReview(ctx, passageTry(passage));
    expect(dayTotals(rows).map((day) => day.count)).toEqual([1]);
    // Until then the dashboard reads the logs, passage days included.
    expect(heatmapCounts(await activityAt(ctx)).slice(-4)).toEqual([
      1, 1, 0, 1,
    ]);

    await ensureReviewActivityDays(ctx, USER, TZ, NOW);
    expect(dayTotals(rows).map((day) => day.count)).toEqual([1, 1, 1]);
    expect(heatmapCounts(await activityAt(ctx)).slice(-4)).toEqual([
      1, 1, 0, 1,
    ]);

    const builtIds = rows("userMemoryReviewDays").map((day) => day._id);
    await ensureReviewActivityDays(ctx, USER, TZ, NOW);
    expect(rows("userMemoryReviewDays").map((day) => day._id)).toEqual(
      builtIds,
    );
  });

  it("keeps running totals equal to a rebuild with verse and passage tries on one day", async () => {
    const { ctx, rows } = fakeCtx();
    await ensureReviewActivityDays(ctx, USER, TZ, NOW - DAY_MS);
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
    expect(dayTotals(rows).map((day) => day.count)).toEqual([1, 3]);
    await applyHeldPassageById(ctx, heldId, USER);
    await applyHeldPassageById(ctx, heldId, USER);

    const running = dayTotals(rows);
    expect(running).toEqual([
      expect.objectContaining({ count: 1, accuracyCount: 0 }),
      expect.objectContaining({ count: 4, accuracySum: 90, accuracyCount: 1 }),
    ]);
    expect(rows("passageReviews")).toHaveLength(4);

    await rebuildReviewActivityDays(ctx, USER, TZ, NOW + 1);
    expect(dayTotals(rows)).toEqual(running);
  });
});
