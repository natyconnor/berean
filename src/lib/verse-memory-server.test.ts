import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  dueCount,
  dueQueue,
  memoryStats,
  reviewForecast,
} from "../../convex/verseMemory";
import {
  insertVerseMemory,
  patchVerseMemory,
  stopMemorizingVerse,
} from "../../convex/lib/verseMemory";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { initialSchedule } from "./memory-scheduler";

const USER = "users:u1" as Id<"users">;
const VERSE_REF = "verseRefs:v1" as Id<"verseRefs">;
const NOW = 1_700_000_000_000;
const LATER = NOW + 60_000;

type Fake = ReturnType<typeof createFakeConvexCtx>;
type Row = Doc<"verseMemory">;

/** Insert a row through the helper, then read it back as stored. */
async function addRow(fake: Fake, overrides: Partial<Row> = {}): Promise<Row> {
  const id = await insertVerseMemory(
    fake.ctx,
    {
      userId: USER,
      verseRefId: VERSE_REF,
      ...initialSchedule(NOW),
      status: "reviewing",
      isHearted: true,
      inMemory: true,
      createdAt: NOW,
      ...overrides,
    },
    NOW,
  );
  return (await fake.ctx.db.get(id)) as Row;
}

function counts(fake: Fake) {
  const [row] = fake.rows("userMemoryStats");
  if (!row) return null;
  const { new: upNext, learning, reviewing, mastered, total } = row;
  return { new: upNext, learning, reviewing, mastered, total };
}

const NONE = { new: 0, learning: 0, reviewing: 0, mastered: 0, total: 0 };

describe("insertVerseMemory", () => {
  it("counts a verse added to Memory under its status", async () => {
    const fake = createFakeConvexCtx();
    await addRow(fake, { status: "learning" });

    expect(fake.rows("verseMemory")).toHaveLength(1);
    expect(counts(fake)).toEqual({ ...NONE, learning: 1, total: 1 });
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({ updatedAt: NOW });
  });

  it.each([false, undefined])(
    "does not count a verse with inMemory %s",
    async (inMemory) => {
      const fake = createFakeConvexCtx();
      await addRow(fake, { inMemory });

      expect(fake.rows("verseMemory")).toHaveLength(1);
      expect(counts(fake)).toBeNull();
    },
  );
});

describe("patchVerseMemory", () => {
  it("writes the schedule and moves the count when the status changes", async () => {
    const fake = createFakeConvexCtx();
    const memory = await addRow(fake);

    await patchVerseMemory(
      fake.ctx,
      memory,
      { status: "mastered", dueAt: LATER },
      LATER,
    );

    expect(fake.rows("verseMemory")[0]).toMatchObject({
      status: "mastered",
      dueAt: LATER,
    });
    expect(counts(fake)).toEqual({ ...NONE, mastered: 1, total: 1 });
    expect(fake.rows("userMemoryStats")[0]).toMatchObject({ updatedAt: LATER });
  });

  it.each([{ dueAt: LATER }, { status: "reviewing" as const, dueAt: LATER }])(
    "leaves the stats untouched when the status stays the same: %o",
    async (patch) => {
      const fake = createFakeConvexCtx();
      const memory = await addRow(fake);

      await patchVerseMemory(fake.ctx, memory, patch, LATER);

      expect(fake.rows("verseMemory")[0]).toMatchObject({ dueAt: LATER });
      expect(counts(fake)).toEqual({ ...NONE, reviewing: 1, total: 1 });
      expect(fake.rows("userMemoryStats")[0]).toMatchObject({ updatedAt: NOW });
    },
  );

  it("counts a verse coming back to Memory once, under its new status", async () => {
    const fake = createFakeConvexCtx();
    const memory = await addRow(fake, { status: "new", inMemory: false });

    await patchVerseMemory(
      fake.ctx,
      memory,
      { inMemory: true, status: "learning" },
      LATER,
    );

    expect(counts(fake)).toEqual({ ...NONE, learning: 1, total: 1 });
  });

  it("takes a verse leaving Memory out of its old status", async () => {
    const fake = createFakeConvexCtx();
    const memory = await addRow(fake);

    await patchVerseMemory(fake.ctx, memory, { inMemory: false }, LATER);

    expect(counts(fake)).toEqual(NONE);
  });

  it.each([false, undefined])(
    "does not count a status change with inMemory %s",
    async (inMemory) => {
      const fake = createFakeConvexCtx();
      const memory = await addRow(fake, { inMemory });

      await patchVerseMemory(fake.ctx, memory, { status: "learning" }, LATER);

      expect(fake.rows("verseMemory")[0]).toMatchObject({ status: "learning" });
      expect(counts(fake)).toBeNull();
    },
  );

  it("clears a field patched to undefined", async () => {
    const fake = createFakeConvexCtx();
    const memory = await addRow(fake, { lastReviewedAt: NOW });

    await patchVerseMemory(
      fake.ctx,
      memory,
      { lastReviewedAt: undefined },
      LATER,
    );

    expect(fake.rows("verseMemory")[0]).not.toHaveProperty("lastReviewedAt");
  });
});

describe("stopMemorizingVerse", () => {
  it("takes the verse out of the counts once and keeps its schedule", async () => {
    const fake = createFakeConvexCtx();
    await addRow(fake);

    await stopMemorizingVerse(fake.ctx, USER, VERSE_REF, LATER);
    await stopMemorizingVerse(fake.ctx, USER, VERSE_REF, LATER);

    expect(fake.rows("verseMemory")[0]).toMatchObject({
      status: "reviewing",
      dueAt: NOW,
      inMemory: false,
    });
    expect(counts(fake)).toEqual(NONE);
  });
});

describe("due reviews behind a long Up next list", () => {
  const DAY = 86_400_000;
  const handlerOf = (fn: unknown) =>
    (fn as { _handler: (ctx: MutationCtx, args: object) => Promise<unknown> })
      ._handler;

  /** 500 Up next verses, all with an earlier `dueAt` than the reviews. */
  async function withLongUpNext() {
    const fake = createFakeConvexCtx();
    fake.signIn(USER);
    const addVerse = async (
      status: Row["status"],
      dueAt: number,
      inMemory = true,
    ) => {
      const verseRefId = await fake.ctx.db.insert("verseRefs", {
        userId: USER,
        book: "Psalms",
        chapter: 119,
        startVerse: 1,
        endVerse: 1,
      });
      await fake.ctx.db.insert("verseMemory", {
        userId: USER,
        verseRefId,
        ...initialSchedule(dueAt),
        status,
        dueAt,
        inMemory,
        createdAt: dueAt,
      });
      return verseRefId;
    };
    for (let i = 0; i < 500; i += 1) await addVerse("new", NOW - 9 * DAY + i);
    const mastered = await addVerse("mastered", NOW - 2 * DAY);
    const reviewing = await addVerse("reviewing", NOW - 3 * DAY);
    await addVerse("learning", NOW - DAY);
    await addVerse("reviewing", NOW + DAY);
    await addVerse("reviewing", NOW - DAY, false);
    return { fake, mastered, reviewing };
  }

  it("still shows them in the queue, soonest first", async () => {
    const { fake, mastered, reviewing } = await withLongUpNext();
    const queue = await handlerOf(dueQueue)(fake.ctx, { now: NOW });
    expect(queue).toMatchObject([
      { verseRefId: reviewing },
      { verseRefId: mastered },
    ]);
  });

  it("still counts them in the badge, the totals and the forecast", async () => {
    const { fake } = await withLongUpNext();
    expect(await handlerOf(dueCount)(fake.ctx, { now: NOW })).toBe(3);
    expect(await handlerOf(memoryStats)(fake.ctx, { now: NOW })).toMatchObject({
      due: 2,
      learningDue: 1,
    });
    const forecast = await handlerOf(reviewForecast)(fake.ctx, {
      now: NOW,
      timeZone: "UTC",
      days: 3,
    });
    expect((forecast as { count: number }[]).map((day) => day.count)).toEqual([
      2, 1, 0,
    ]);
  });
});
