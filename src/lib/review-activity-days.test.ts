import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  ensureReviewActivityDays,
  insertVerseMemoryReview,
  rebuildReviewActivityDays,
} from "../../convex/lib/reviewActivityDays";
import { DAY_MS } from "./memory-scheduler";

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
      Object.assign(row, patch);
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
        take: (count: number) => Promise.resolve(rows().slice(0, count)),
        collect: () => Promise.resolve(rows()),
      };
      return chain;
    },
  };
  return {
    ctx: { db } as unknown as MutationCtx,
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
