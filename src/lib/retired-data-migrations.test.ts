import { describe, expect, it } from "vitest";

import type { MutationCtx } from "../../convex/_generated/server";
import {
  clearUnifiedReviewFlag,
  deleteGospelParallels,
} from "../../convex/migrations";
import {
  createFakeConvexCtx,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
const clearFlag = handlerOf(clearUnifiedReviewFlag);
const deleteParallels = handlerOf(deleteGospelParallels);

/** Run a migration and every batch it schedules; returns the last result. */
async function runAll(fake: FakeConvexCtx, handler: Handler, args: object) {
  let result = await handler(fake.ctx, args);
  let batches = 1;
  while (fake.scheduled.length > 0) {
    const next = fake.scheduled.shift()?.at(-1) as object;
    result = await handler(fake.ctx, next);
    batches += 1;
  }
  return { result, batches };
}

async function insertRow(fake: FakeConvexCtx, table: string, doc: object) {
  const db = fake.ctx.db as unknown as {
    insert: (name: string, row: object) => Promise<string>;
  };
  return await db.insert(table, doc);
}

describe("clearUnifiedReviewFlag", () => {
  it("clears true and false flags across batches and keeps every other field", async () => {
    const fake = createFakeConvexCtx();
    for (const [name, flag] of [
      ["Psalm 1", { unifiedReviewEnabled: false }],
      ["Psalm 16", { unifiedReviewEnabled: true }],
      ["Team", {}],
    ] as const) {
      await insertRow(fake, "packs", { name, kind: "scope", ...flag });
    }

    const first = await runAll(fake, clearFlag, { batchSize: 1 });

    expect(first.batches).toBeGreaterThan(1);
    expect(first.result).toEqual({
      totalScanned: 3,
      totalCleared: 2,
      isDone: true,
    });
    const packs = fake.rows("packs");
    expect(packs.map((pack) => pack.name)).toEqual([
      "Psalm 1",
      "Psalm 16",
      "Team",
    ]);
    for (const pack of packs) {
      expect(pack).not.toHaveProperty("unifiedReviewEnabled");
      expect(pack.kind).toBe("scope");
    }

    const again = await runAll(fake, clearFlag, {});
    expect(again.result).toMatchObject({ totalCleared: 0, isDone: true });
  });
});

describe("deleteGospelParallels", () => {
  it("empties the table across batches", async () => {
    const fake = createFakeConvexCtx();
    for (const label of ["a", "b", "c"]) {
      await insertRow(fake, "gospelParallels", { label });
    }
    await insertRow(fake, "packs", { name: "Kept" });

    const { result, batches } = await runAll(fake, deleteParallels, {
      batchSize: 2,
    });

    expect(batches).toBe(2);
    expect(result).toEqual({ totalDeleted: 3, isDone: true });
    expect(fake.rows("gospelParallels")).toEqual([]);
    expect(fake.rows("packs")).toHaveLength(1);
  });
});
