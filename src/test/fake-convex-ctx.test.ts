import { describe, expect, it } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import { createFakeConvexCtx } from "./fake-convex-ctx";

const USER = "users:u" as Id<"users">;
const PACK = "packs:p" as Id<"packs">;

/** Inserts one pack verse per `order`, so insert order isn't index order. */
async function seedPackVerses(orders: number[]) {
  const fake = createFakeConvexCtx();
  for (const order of orders) {
    await fake.ctx.db.insert("packVerses", {
      userId: USER,
      packId: PACK,
      verseRefId: `verseRefs:${order}` as Id<"verseRefs">,
      order,
      // Runs against `order`, so sorting by it would be caught.
      createdAt: 100 - order,
    });
  }
  const byOrder = () =>
    fake.ctx.db
      .query("packVerses")
      .withIndex("by_userId_packId_order", (q) =>
        q.eq("userId", USER).eq("packId", PACK),
      );
  return { ...fake, byOrder };
}

const ordersOf = (rows: { order: number }[]) => rows.map((row) => row.order);

describe("createFakeConvexCtx", () => {
  it("returns snapshots that later writes don't change", async () => {
    const { ctx, get } = createFakeConvexCtx();
    const tags = ["old"];
    const id = await ctx.db.insert("notes", {
      content: "note",
      tags,
      createdAt: 1,
      updatedAt: 1,
    });
    tags.push("changed by the caller");
    const read = await ctx.db.get(id);
    const [queried] = await ctx.db.query("notes").collect();
    await ctx.db.patch(id, { tags: ["new"] });

    expect(read?.tags).toEqual(["old"]);
    expect(queried?.tags).toEqual(["old"]);
    expect((await ctx.db.get(id))?.tags).toEqual(["new"]);

    read?.tags.push("changed by a reader");
    expect(get(id)?.tags).toEqual(["new"]);
  });

  it("sorts by the index's fields, in both directions", async () => {
    const { byOrder } = await seedPackVerses([2, 0, 3, 1]);
    expect(ordersOf(await byOrder().collect())).toEqual([0, 1, 2, 3]);
    expect(ordersOf(await byOrder().order("desc").take(2))).toEqual([3, 2]);
    expect((await byOrder().order("desc").first())?.order).toBe(3);
  });

  it("falls back to creation time, not createdAt", async () => {
    const { ctx } = await seedPackVerses([2, 0, 3, 1]);
    const rows = await ctx.db.query("packVerses").collect();
    expect(ordersOf(rows)).toEqual([2, 0, 3, 1]);
  });

  it.each([
    ["asc", [0, 1, 2, 3, 4]],
    ["desc", [4, 3, 2, 1, 0]],
  ] as const)("paginates %s without gaps or repeats", async (dir, expected) => {
    const { ctx, byOrder } = await seedPackVerses([2, 0, 4, 3, 1]);
    const seen: number[] = [];
    let cursor: string | null = null;
    for (let page = 1; page <= 3; page += 1) {
      const result = await byOrder()
        .order(dir)
        .paginate({ numItems: 2, cursor });
      seen.push(...ordersOf(result.page));
      expect(result.isDone).toBe(page === 3);
      // The cursor marks a position, so deleting its row loses nothing.
      if (page === 1) await ctx.db.delete(result.page[1]._id);
      cursor = result.continueCursor;
    }
    expect(seen).toEqual(expected);
    expect((await byOrder().paginate({ numItems: 2, cursor })).page).toEqual(
      [],
    );
  });

  it("sorts a missing field first and lets a range match it", async () => {
    const { ctx } = createFakeConvexCtx();
    for (const inMemory of [true, undefined, false]) {
      await ctx.db.insert("verseMemory", {
        userId: USER,
        verseRefId: "verseRefs:v" as Id<"verseRefs">,
        status: "new",
        learnStage: 0,
        ease: 1.8,
        intervalDays: 0,
        dueAt: 0,
        consecutiveCorrect: 0,
        lapses: 0,
        createdAt: 0,
        inMemory,
      });
    }
    const flags = async (onlyBeforeTrue: boolean) =>
      (
        await ctx.db
          .query("verseMemory")
          .withIndex("by_userId_inMemory", (q) => {
            const mine = q.eq("userId", USER);
            return onlyBeforeTrue ? mine.lt("inMemory", true) : mine;
          })
          .collect()
      ).map((row) => row.inMemory);
    expect(await flags(false)).toEqual([undefined, false, true]);
    expect(await flags(true)).toEqual([undefined, false]);
  });

  it("rejects an index the schema doesn't define", () => {
    const { ctx } = createFakeConvexCtx();
    expect(() =>
      ctx.db.query("notes").withIndex("by_missing" as "by_userId"),
    ).toThrow("No index by_missing on table notes");
  });

  it("rejects unique() on two matches and writes to a missing row", async () => {
    const { ctx } = createFakeConvexCtx();
    const user = await ctx.db.insert("users", {});
    await ctx.db.insert("users", {});
    await expect(ctx.db.query("users").unique()).rejects.toThrow(
      "unique() matched 2 rows in users",
    );
    await ctx.db.delete(user);
    await expect(ctx.db.delete(user)).rejects.toThrow("Missing document");
    await expect(ctx.db.patch(user, { name: "x" })).rejects.toThrow(
      "Missing document",
    );
    await expect(ctx.db.replace(user, { name: "x" })).rejects.toThrow(
      "Missing document",
    );
  });
});
