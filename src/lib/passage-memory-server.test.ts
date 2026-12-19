import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import {
  applyHeldAttempt,
  introduceNext,
  notePracticeRecital,
  startOver,
} from "../../convex/passageMemory";
import { freezeScopePacksForUser } from "../../convex/lib/freezeScopePacks";
import {
  celebrationPendingPatch,
  needsCelebration,
} from "../../convex/lib/passageCelebration";
import {
  ensurePassageDueBackfill,
  loadPassageDueRecords,
} from "../../convex/lib/passageDue";
import {
  deletePassageAndReviews,
  insertPassageMemory,
  markPassageCelebrated,
  passageReviewTries,
  patchPassageMemory,
} from "../../convex/lib/passageMemory";
import { ensurePassageHearts, memorizeSpan } from "../../convex/lib/memorize";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { initialSchedule } from "./memory-scheduler";
import {
  localDayIndex,
  PASSAGE_MAX_ADDS_PER_DAY,
  passageTodayKey,
} from "./passage-frontier";
import type { PassagePiece } from "./passage-pieces";

const USER = "users:u1" as Id<"users">;
const NOW = 1_700_000_000_000;

type Fake = ReturnType<typeof createFakeConvexCtx>;

function makePiece(
  index: number,
  attachment: PassagePiece["attachment"],
  startVerse = index + 1,
  endVerse = index + 1,
): PassagePiece {
  return {
    index,
    book: "Psalms",
    chapter: 23,
    startVerse,
    endVerse,
    sectionIndex: 0,
    attachment,
    learnStage: attachment === "solid" ? 3 : 0,
    stageReps: 0,
  };
}

async function insertPack(
  fake: Fake,
  name: string,
  fields: Partial<Doc<"packs">> = {},
): Promise<Id<"packs">> {
  return await fake.ctx.db.insert("packs", {
    userId: USER,
    name,
    kind: "scope",
    createdAt: NOW,
    lastOpenedAt: NOW,
    ...fields,
  });
}

function chapterScope(book: string, chapter: number) {
  return {
    books: [book],
    chapterRanges: [{ book, startChapter: chapter, endChapter: chapter }],
    tags: [],
    tagMatchMode: "any" as const,
  };
}

async function insertBuildingPassage(fake: Fake) {
  const packId = await insertPack(fake, "Psalm 23");
  return await insertPassageMemory(fake.ctx, {
    userId: USER,
    packId,
    now: NOW,
    plan: {
      status: "building",
      pieces: [makePiece(0, "solid", 1, 3), makePiece(1, "unreached", 4, 6)],
      schedule: initialSchedule(NOW),
    },
  });
}

describe("passageMemoryDue skinny cache", () => {
  it("writes a due row alongside a new passage", async () => {
    const fake = createFakeConvexCtx();
    const passage = await insertBuildingPassage(fake);

    expect(fake.rows("passageMemoryDue")).toHaveLength(1);
    expect(fake.rows("passageMemoryDue")[0]).toMatchObject({
      passageMemoryId: passage._id,
      status: "building",
      solidCount: 1,
      hasUnreached: true,
      pieceCount: 2,
    });
  });

  it("updates the due row when the passage is patched", async () => {
    const fake = createFakeConvexCtx();
    const passage = await insertBuildingPassage(fake);

    await patchPassageMemory(fake.ctx, passage._id, {
      status: "reviewing",
      pieces: [makePiece(0, "solid", 1, 3), makePiece(1, "solid", 4, 6)],
      dueAt: NOW + 86_400_000,
      updatedAt: NOW + 100,
    });

    expect(fake.rows("passageMemoryDue")).toHaveLength(1);
    expect(fake.rows("passageMemoryDue")[0]).toMatchObject({
      status: "reviewing",
      solidCount: 2,
      hasUnreached: false,
      dueAt: NOW + 86_400_000,
    });
  });

  it("deletes the due row with the passage", async () => {
    const fake = createFakeConvexCtx();
    const passage = await insertBuildingPassage(fake);

    await deletePassageAndReviews(fake.ctx, passage);

    expect(fake.rows("passageMemory")).toHaveLength(0);
    expect(fake.rows("passageMemoryDue")).toHaveLength(0);
  });

  it("keeps a deleted passage's heart as a plain range heart", async () => {
    const fake = createFakeConvexCtx();
    const passage = await insertBuildingPassage(fake);
    await ensurePassageHearts(fake.ctx, USER, passage, NOW);
    expect(fake.rows("savedVerses")[0]).toHaveProperty(
      "passageMemoryId",
      passage._id,
    );

    await deletePassageAndReviews(fake.ctx, passage);

    expect(fake.rows("savedVerses")).toHaveLength(1);
    expect(fake.rows("savedVerses")[0]).not.toHaveProperty("passageMemoryId");
  });
});

describe("passageMemoryDue backfill", () => {
  function dueRow(
    packId: Id<"packs">,
    passageMemoryId: Id<"passageMemory">,
  ): Omit<Doc<"passageMemoryDue">, "_id" | "_creationTime"> {
    return {
      userId: USER,
      packId,
      passageMemoryId,
      status: "building",
      dueAt: NOW,
      learningDueAt: NOW,
      addsOnDay: 0,
      hasUnreached: true,
      hasIntroduced: false,
      solidCount: 0,
      attachedCount: 0,
      pieceCount: 1,
    };
  }

  /** A pre-cache passage with one orphaned and two duplicate due rows. */
  async function seedPreBackfill(fake: Fake) {
    const packId = await insertPack(fake, "Psalm 1");
    // Inserted directly, as data written before the cache existed.
    const passageId = await fake.ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "building",
      pieces: [makePiece(0, "unreached", 1, 6)],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 0,
      dueAt: NOW,
      consecutiveCorrect: 0,
      lapses: 0,
      stageReps: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await fake.ctx.db.insert(
      "passageMemoryDue",
      dueRow(
        "packs:deleted" as Id<"packs">,
        "passageMemory:deleted" as Id<"passageMemory">,
      ),
    );
    await fake.ctx.db.insert("passageMemoryDue", dueRow(packId, passageId));
    await fake.ctx.db.insert("passageMemoryDue", dueRow(packId, passageId));
    return passageId;
  }

  it("reads the full passage rows until the user is backfilled", async () => {
    const fake = createFakeConvexCtx();
    const passageId = await seedPreBackfill(fake);

    const records = await loadPassageDueRecords(fake.ctx, USER, NOW);

    expect(records.map((record) => record.passageMemoryId)).toEqual([
      passageId,
    ]);
  });

  it("deletes orphans, collapses duplicates, and marks the user backfilled", async () => {
    const fake = createFakeConvexCtx();
    const passageId = await seedPreBackfill(fake);

    await ensurePassageDueBackfill(fake.ctx, USER, NOW);

    expect(
      fake.rows("passageMemoryDue").map((row) => row.passageMemoryId),
    ).toEqual([passageId]);
    expect(fake.rows("userPassageDueState")[0]).toMatchObject({
      backfilled: true,
    });
    expect(await loadPassageDueRecords(fake.ctx, USER, NOW)).toHaveLength(1);
  });

  it("does nothing when backfill runs again", async () => {
    const fake = createFakeConvexCtx();
    await seedPreBackfill(fake);
    await ensurePassageDueBackfill(fake.ctx, USER, NOW);
    const before = fake.rows("passageMemoryDue").map((row) => ({ ...row }));

    await ensurePassageDueBackfill(fake.ctx, USER, NOW + 100);

    expect(fake.rows("passageMemoryDue")).toEqual(before);
  });
});

describe("freezeScopePacksForUser", () => {
  /** Romans 8:28 listed in a populated scope pack, an empty Psalm 1 scope pack, and an active Psalm 23 passage. */
  async function seedPacks(fake: Fake) {
    await memorizeSpan(
      fake.ctx,
      USER,
      { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
      NOW,
      { upNext: false },
    );
    const populated = await insertPack(fake, "Romans 8", {
      scope: chapterScope("Romans", 8),
      presetId: "romans-8",
      unifiedReviewEnabled: true,
    });
    const emptyEligible = await insertPack(fake, "Psalm 1", {
      scope: chapterScope("Psalms", 1),
    });
    const activePassage = await insertPack(fake, "Psalm 23", {
      scope: chapterScope("Psalms", 23),
    });
    await insertPassageMemory(fake.ctx, {
      userId: USER,
      packId: activePassage,
      now: NOW,
      plan: {
        status: "building",
        pieces: [makePiece(0, "unreached", 1, 6)],
        schedule: initialSchedule(NOW),
      },
    });
    return { populated, emptyEligible, activePassage };
  }

  it("turns a populated scope pack into a custom pack that lists its verses", async () => {
    const fake = createFakeConvexCtx();
    const { populated } = await seedPacks(fake);

    const result = await freezeScopePacksForUser(fake.ctx, USER, NOW + 10);

    expect(result).toEqual({ packsFrozen: 1, packsKept: 1, versesListed: 1 });
    const frozen = (await fake.ctx.db.get(populated)) as Doc<"packs">;
    expect(frozen.kind).toBe("custom");
    expect(frozen.scope).toBeUndefined();
    expect(frozen.presetId).toBeUndefined();
    expect(frozen.unifiedReviewEnabled).toBeUndefined();
    expect(fake.rows("packVerses")).toHaveLength(1);
  });

  it("keeps an empty passage-eligible pack and an active passage's pack as scope packs", async () => {
    const fake = createFakeConvexCtx();
    const { emptyEligible, activePassage } = await seedPacks(fake);

    await freezeScopePacksForUser(fake.ctx, USER, NOW + 10);

    expect((await fake.ctx.db.get(emptyEligible))?.kind).toBe("scope");
    expect((await fake.ctx.db.get(activePassage))?.kind).toBe("scope");
  });

  it("lists no verses twice when run again", async () => {
    const fake = createFakeConvexCtx();
    await seedPacks(fake);
    await freezeScopePacksForUser(fake.ctx, USER, NOW + 10);

    const second = await freezeScopePacksForUser(fake.ctx, USER, NOW + 20);

    expect(second).toEqual({ packsFrozen: 0, packsKept: 1, versesListed: 0 });
    expect(fake.rows("packVerses")).toHaveLength(1);
  });
});

describe("passage celebration", () => {
  it("is pending only on a first graduation out of building", () => {
    expect(
      celebrationPendingPatch({ status: "building" }, "reviewing", 500),
    ).toEqual({ celebrationPendingAt: 500 });
    expect(
      celebrationPendingPatch({ status: "reviewing" }, "mastered", 500),
    ).toEqual({});
    expect(
      celebrationPendingPatch(
        { status: "building", celebratedAt: 1 },
        "reviewing",
        500,
      ),
    ).toEqual({});
  });

  it("is needed while pending and not yet celebrated", () => {
    expect(needsCelebration({ celebrationPendingAt: 1 })).toBe(true);
    expect(needsCelebration({ celebrationPendingAt: 1, celebratedAt: 2 })).toBe(
      false,
    );
  });

  async function insertPendingPassage(fake: Fake) {
    const packId = await insertPack(fake, "Psalm 1");
    const passage = await insertPassageMemory(fake.ctx, {
      userId: USER,
      packId,
      now: NOW,
      plan: {
        status: "reviewing",
        pieces: [makePiece(0, "solid", 1, 6)],
        schedule: initialSchedule(NOW),
      },
    });
    await fake.ctx.db.patch(passage._id, { celebrationPendingAt: NOW });
    return (await fake.ctx.db.get(passage._id)) as Doc<"passageMemory">;
  }

  it("marks a pending passage celebrated and clears pending", async () => {
    const fake = createFakeConvexCtx();
    const pending = await insertPendingPassage(fake);

    await markPassageCelebrated(fake.ctx, pending, NOW + 50);

    const row = (await fake.ctx.db.get(pending._id)) as Doc<"passageMemory">;
    expect(row.celebratedAt).toBe(NOW + 50);
    expect(row.celebrationPendingAt).toBeUndefined();
  });

  it("keeps the first celebratedAt when marked again", async () => {
    const fake = createFakeConvexCtx();
    const pending = await insertPendingPassage(fake);
    await markPassageCelebrated(fake.ctx, pending, NOW + 50);
    const celebrated = (await fake.ctx.db.get(
      pending._id,
    )) as Doc<"passageMemory">;

    await markPassageCelebrated(fake.ctx, celebrated, NOW + 999);

    expect((await fake.ctx.db.get(pending._id))?.celebratedAt).toBe(NOW + 50);
  });
});

describe("passageReviewTries", () => {
  it("keeps only this passage's whole-passage reviews, newest first", () => {
    const passageId = "passageMemory:1" as Id<"passageMemory">;
    const otherId = "passageMemory:2" as Id<"passageMemory">;
    const log = (
      kind: Doc<"passageReviews">["kind"],
      accuracy: number,
      createdAt: number,
      id = passageId,
    ): Doc<"passageReviews"> => ({
      _id: `passageReviews:${createdAt}` as Id<"passageReviews">,
      _creationTime: createdAt,
      userId: USER,
      packId: "packs:1" as Id<"packs">,
      passageMemoryId: id,
      kind,
      quality: "close",
      accuracy,
      createdAt,
    });

    expect(
      passageReviewTries(
        [
          log("review", 40, 5),
          log("rope", 10, 4),
          log("review", 30, 3, otherId),
          log("frontier", 20, 2),
          log("review", 90, 1),
        ],
        passageId,
      ),
    ).toEqual([
      { accuracy: 40, createdAt: 5 },
      { accuracy: 90, createdAt: 1 },
    ]);
  });
});

describe("passage saves use server arrival time", () => {
  const DEVICE_NOW = NOW + 86_400_000;
  type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
  const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
  const introduceHandler = handlerOf(introduceNext);
  const startOverHandler = handlerOf(startOver);
  const applyHeldHandler = handlerOf(applyHeldAttempt);
  const notePracticeHandler = handlerOf(notePracticeRecital);

  async function exhaustAddsOnDeviceDay(
    fake: Fake,
    passageId: Id<"passageMemory">,
  ) {
    await patchPassageMemory(fake.ctx, passageId, {
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: localDayIndex(DEVICE_NOW, 0),
    });
  }

  function withAuth(fake: Fake) {
    (fake.ctx as { auth: unknown }).auth = {
      getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
    };
    return fake;
  }

  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("introduces the next piece at server time, ignoring a day-off device now", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const passage = await insertBuildingPassage(fake);
    await introduceHandler(fake.ctx, {
      packId: passage.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    });
    const next = fake.rows("passageMemory")[0];
    expect(next?.updatedAt).toBe(NOW);
    expect(next?.lastSessionAt).toBe(NOW);
    const introduced = (
      next?.pieces as Array<{ attachment: string; dueAt?: number }>
    ).find((piece) => piece.attachment === "learning");
    expect(introduced?.dueAt).toBe(NOW);
  });

  it("resets a passage at server time", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const passage = await insertBuildingPassage(fake);
    await startOverHandler(fake.ctx, {
      packId: passage.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    });
    expect(fake.rows("passageMemory")[0]).toMatchObject({
      updatedAt: NOW,
    });
  });

  it("builds returned views from server time, not the caller's device now", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const passage = await insertBuildingPassage(fake);
    await exhaustAddsOnDeviceDay(fake, passage._id);

    const introduced = (await introduceHandler(fake.ctx, {
      packId: passage.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    })) as { remainingIntroduces: number; addDayKey?: number };
    expect(introduced.remainingIntroduces).toBe(PASSAGE_MAX_ADDS_PER_DAY - 1);
    expect(introduced.addDayKey).toBe(passageTodayKey(NOW, 0));

    const reset = await insertBuildingPassage(fake);
    await exhaustAddsOnDeviceDay(fake, reset._id);
    const startedOver = (await startOverHandler(fake.ctx, {
      packId: reset.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    })) as { dueAt: number; remainingIntroduces: number };
    expect(startedOver.dueAt).toBe(NOW);
    expect(startedOver.remainingIntroduces).toBe(PASSAGE_MAX_ADDS_PER_DAY);

    const practice = await insertBuildingPassage(fake);
    await exhaustAddsOnDeviceDay(fake, practice._id);
    const practiced = (await notePracticeHandler(fake.ctx, {
      packId: practice.packId,
      verseScores: [],
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    })) as { remainingIntroduces: number };
    expect(practiced.remainingIntroduces).toBe(PASSAGE_MAX_ADDS_PER_DAY);

    const held = await insertBuildingPassage(fake);
    await exhaustAddsOnDeviceDay(fake, held._id);
    const applied = (await applyHeldHandler(fake.ctx, {
      heldId: "heldPassageAttempts:missing" as Id<"heldPassageAttempts">,
      packId: held.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    })) as { remainingIntroduces: number };
    expect(applied.remainingIntroduces).toBe(PASSAGE_MAX_ADDS_PER_DAY);
  });

  it("keys today's introduces with the IANA zone and falls back to the offset", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const zoned = await insertBuildingPassage(fake);
    const zonedView = (await introduceHandler(fake.ctx, {
      packId: zoned.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
      timeZone: "UTC",
    })) as { addDayKey?: number };
    expect(zonedView.addDayKey).toBe(passageTodayKey(NOW, 0, "UTC"));

    const offset = await insertBuildingPassage(fake);
    const offsetView = (await introduceHandler(fake.ctx, {
      packId: offset.packId,
      now: DEVICE_NOW,
      tzOffsetMinutes: 0,
    })) as { addDayKey?: number };
    expect(offsetView.addDayKey).toBe(localDayIndex(NOW, 0));
  });
});
