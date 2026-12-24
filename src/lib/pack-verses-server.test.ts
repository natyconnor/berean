import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { memorizeSpan } from "../../convex/lib/memorize";
import { loadPackVerseRows } from "../../convex/lib/packs";
import {
  findVerseMemory,
  stopMemorizingVerse,
} from "../../convex/lib/verseMemory";
import { findOrCreateVerseRefId } from "../../convex/lib/verseRefs";
import {
  addVerse,
  createAndMemorize,
  removeVerse,
  reorder,
  restoreVerse,
} from "../../convex/packs";
import {
  createFakeConvexCtx,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";

const USER = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;
const NOW = 1_700_000_000_000;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
const createHandler = handlerOf(createAndMemorize);
const addHandler = handlerOf(addVerse);
const removeHandler = handlerOf(removeVerse);
const reorderHandler = handlerOf(reorder);
const restoreHandler = handlerOf(restoreVerse);

const john3 = (verse: number) => ({
  book: "John",
  chapter: 3,
  startVerse: verse,
  endVerse: verse,
});

/** A signed-in user with a custom pack of John 3 verses, in the order given. */
async function seedPack(verses: number[]) {
  const fake = createFakeConvexCtx();
  fake.signIn(USER);
  const { ctx } = fake;
  const { packId } = (await createHandler(ctx, {
    name: "John 3",
    spans: verses.map(john3),
    now: NOW,
  })) as { packId: Id<"packs"> };

  const refOf = (verse: number) =>
    findOrCreateVerseRefId(ctx, USER, john3(verse));
  return {
    fake,
    ctx,
    packId,
    refOf,
    refsOf: (list: number[]) => Promise.all(list.map(refOf)),
    memoryOf: async (verse: number) =>
      findVerseMemory(ctx, USER, await refOf(verse)),
    /** The pack's rows in saved order, as `[verse, order]`. */
    saved: async () => {
      const rows = await loadPackVerseRows(ctx, USER, packId);
      return rows.map((row) => [
        fake.get(row.verseRefId)?.startVerse,
        row.order,
      ]);
    },
  };
}

/** A pack the user can't edit verse by verse. */
async function insertPack(
  fake: FakeConvexCtx,
  userId: Id<"users">,
  kind: Doc<"packs">["kind"],
) {
  return await fake.ctx.db.insert("packs", {
    userId,
    name: "Other",
    kind,
    createdAt: NOW,
    lastOpenedAt: NOW,
  });
}

describe("packs.addVerse", () => {
  it("appends the verse as Up next and hearts it", async () => {
    const { fake, ctx, packId, memoryOf, saved } = await seedPack([17, 16]);
    await addHandler(ctx, { id: packId, ...john3(1) });

    expect(await saved()).toEqual([
      [17, 0],
      [16, 1],
      [1, 2],
    ]);
    expect(await memoryOf(1)).toMatchObject({
      status: "new",
      inMemory: true,
      isHearted: true,
    });
    expect(fake.rows("savedVerses")).toHaveLength(3);
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({ new: 3, total: 3 });
  });

  it("leaves a verse already in the pack where it is", async () => {
    const { ctx, packId, saved } = await seedPack([16, 17]);
    await addHandler(ctx, { id: packId, ...john3(16) });
    expect(await saved()).toEqual([
      [16, 0],
      [17, 1],
    ]);
  });

  it("appends after the last order when an earlier verse was removed", async () => {
    const { ctx, packId, refOf, saved } = await seedPack([16, 17, 18]);
    await removeHandler(ctx, { id: packId, verseRefId: await refOf(16) });
    await addHandler(ctx, { id: packId, ...john3(1) });
    expect(await saved()).toEqual([
      [17, 1],
      [18, 2],
      [1, 3],
    ]);
  });

  it("keeps the progress of a verse already being learned", async () => {
    const { fake, ctx, packId, memoryOf } = await seedPack([16]);
    await memorizeSpan(ctx, USER, john3(17), NOW, { upNext: false });
    await addHandler(ctx, { id: packId, ...john3(17) });
    expect((await memoryOf(17))?.status).toBe("learning");
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({
      new: 1,
      learning: 1,
      total: 2,
    });
  });

  it("rejects scope packs, other users' packs and verses that don't exist", async () => {
    const { fake, ctx, packId, saved } = await seedPack([16]);
    const scopePack = await insertPack(fake, USER, "scope");
    const theirs = await insertPack(fake, OTHER_USER, "custom");

    await expect(
      addHandler(ctx, { id: scopePack, ...john3(17) }),
    ).rejects.toThrow(ConvexError);
    await expect(addHandler(ctx, { id: theirs, ...john3(17) })).rejects.toThrow(
      "Pack not found",
    );
    await expect(addHandler(ctx, { id: packId, ...john3(99) })).rejects.toThrow(
      ConvexError,
    );
    expect(await saved()).toEqual([[16, 0]]);
    expect(fake.rows("packVerses")).toHaveLength(1);
    expect(fake.rows("verseMemory")).toHaveLength(1);
  });
});

describe("packs.reorder", () => {
  it("saves the new order, closing gaps left by removed verses", async () => {
    const { ctx, packId, refOf, refsOf, saved } = await seedPack([
      16, 17, 18, 19,
    ]);
    await removeHandler(ctx, { id: packId, verseRefId: await refOf(17) });
    await reorderHandler(ctx, {
      id: packId,
      orderedVerseRefIds: await refsOf([19, 16, 18]),
    });
    expect(await saved()).toEqual([
      [19, 0],
      [16, 1],
      [18, 2],
    ]);
  });

  it("keeps a stopped verse's slot when only shown verses are sent", async () => {
    const { ctx, packId, refOf, refsOf, saved } = await seedPack([16, 17, 18]);
    await stopMemorizingVerse(ctx, USER, await refOf(17), NOW);
    await reorderHandler(ctx, {
      id: packId,
      orderedVerseRefIds: await refsOf([18, 16]),
    });
    expect(await saved()).toEqual([
      [18, 0],
      [17, 1],
      [16, 2],
    ]);
  });

  it.each([
    ["misses a verse", [17, 16]],
    ["repeats a verse", [18, 17, 17]],
    ["has a verse from outside the pack", [18, 17, 1]],
  ])("rejects an order that %s, and changes nothing", async (_, verses) => {
    const { ctx, packId, refsOf, saved } = await seedPack([16, 17, 18]);
    await expect(
      reorderHandler(ctx, {
        id: packId,
        orderedVerseRefIds: await refsOf(verses),
      }),
    ).rejects.toThrow("That order doesn't match the verses in this pack.");
    expect(await saved()).toEqual([
      [16, 0],
      [17, 1],
      [18, 2],
    ]);
  });

  it("rejects scope packs and other users' packs", async () => {
    const { fake, ctx } = await seedPack([16]);
    await expect(
      reorderHandler(ctx, {
        id: await insertPack(fake, USER, "scope"),
        orderedVerseRefIds: [],
      }),
    ).rejects.toThrow("Can only reorder custom packs");
    await expect(
      reorderHandler(ctx, {
        id: await insertPack(fake, OTHER_USER, "custom"),
        orderedVerseRefIds: [],
      }),
    ).rejects.toThrow("Pack not found");
  });
});

describe("packs.restoreVerse", () => {
  it("undoes a removal: same place, and back in Memory as Up next", async () => {
    const { fake, ctx, packId, refOf, memoryOf, saved } = await seedPack([
      16, 17, 18,
    ]);
    const verseRefId = await refOf(17);
    const order = await removeHandler(ctx, { id: packId, verseRefId });
    expect(order).toBe(1);
    expect((await memoryOf(17))?.inMemory).not.toBe(true);

    await restoreHandler(ctx, { id: packId, verseRefId, order });
    expect(await saved()).toEqual([
      [16, 0],
      [17, 1],
      [18, 2],
    ]);
    expect(await memoryOf(17)).toMatchObject({ status: "new", inMemory: true });
    expect(fake.rows("savedVerses")).toHaveLength(3);
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({ new: 3, total: 3 });
  });

  it("shifts later verses down when the slot was taken since", async () => {
    const { ctx, packId, refOf, refsOf, saved } = await seedPack([16, 17, 18]);
    const verseRefId = await refOf(16);
    const order = await removeHandler(ctx, { id: packId, verseRefId });
    await reorderHandler(ctx, {
      id: packId,
      orderedVerseRefIds: await refsOf([18, 17]),
    });
    await restoreHandler(ctx, { id: packId, verseRefId, order });
    expect(await saved()).toEqual([
      [16, 0],
      [18, 1],
      [17, 2],
    ]);
  });

  it("keeps a started verse's progress", async () => {
    const { ctx, packId, refOf, memoryOf } = await seedPack([16, 17]);
    const memory = await memoryOf(17);
    await ctx.db.patch(memory!._id, { status: "learning", learnStage: 2 });
    const verseRefId = await refOf(17);
    const order = await removeHandler(ctx, { id: packId, verseRefId });
    await restoreHandler(ctx, { id: packId, verseRefId, order });
    expect(await memoryOf(17)).toMatchObject({
      status: "learning",
      learnStage: 2,
      inMemory: true,
    });
  });

  it("changes nothing when Undo is sent twice", async () => {
    const { ctx, packId, refOf, saved } = await seedPack([16, 17]);
    const verseRefId = await refOf(16);
    const order = await removeHandler(ctx, { id: packId, verseRefId });
    await restoreHandler(ctx, { id: packId, verseRefId, order });
    await restoreHandler(ctx, { id: packId, verseRefId, order });
    expect(await saved()).toEqual([
      [16, 0],
      [17, 1],
    ]);
  });

  it("rejects another user's verse, scope packs and other users' packs", async () => {
    const { fake, ctx, packId, refOf, saved } = await seedPack([16]);
    const verseRefId = await refOf(17);
    await expect(
      restoreHandler(ctx, {
        id: packId,
        verseRefId: await findOrCreateVerseRefId(ctx, OTHER_USER, john3(17)),
        order: 0,
      }),
    ).rejects.toThrow("Verse not found");
    await expect(
      restoreHandler(ctx, {
        id: await insertPack(fake, USER, "scope"),
        verseRefId,
        order: 0,
      }),
    ).rejects.toThrow("Can only restore verses to custom packs");
    await expect(
      restoreHandler(ctx, {
        id: await insertPack(fake, OTHER_USER, "custom"),
        verseRefId,
        order: 0,
      }),
    ).rejects.toThrow("Pack not found");
    expect(await saved()).toEqual([[16, 0]]);
  });
});
