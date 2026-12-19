import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConvexError } from "convex/values";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { memorize, startOver } from "../../convex/verseMemory";
import { createAndMemorize } from "../../convex/packs";
import { heartMany } from "../../convex/savedVerses";
import {
  ensurePassageHearts,
  loadMemorizeStartStatus,
  memorizeSpan,
  releaseUnstartedVerses,
  stopMemorizingPack,
} from "../../convex/lib/memorize";
import { insertPassageMemory } from "../../convex/lib/passageMemory";
import {
  heartSpanIfAbsent,
  unheartByVerseRefId,
} from "../../convex/lib/savedVerses";
import {
  findVerseMemory,
  stopMemorizingVerse,
} from "../../convex/lib/verseMemory";
import { findOrCreateVerseRefId } from "../../convex/lib/verseRefs";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { initialSchedule } from "./memory-scheduler";
import type { PassagePiece } from "./passage-pieces";

const USER = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;
const NOW = 1_700_000_000_000;

type Fake = ReturnType<typeof createFakeConvexCtx>;

const JOHN_1_1 = { book: "John", chapter: 1, startVerse: 1, endVerse: 1 };
const JOHN_3_16 = { book: "John", chapter: 3, startVerse: 16, endVerse: 16 };
const JOHN_3_16_18 = { book: "John", chapter: 3, startVerse: 16, endVerse: 18 };
const JOHN_11_35 = { book: "John", chapter: 11, startVerse: 35, endVerse: 35 };
const ROMANS_8_28 = {
  book: "Romans",
  chapter: 8,
  startVerse: 28,
  endVerse: 28,
};
const PSALM_23_1 = { book: "Psalms", chapter: 23, startVerse: 1, endVerse: 1 };
const PSALM_23 = { book: "Psalms", chapter: 23, startVerse: 1, endVerse: 6 };

function makePiece(
  index: number,
  book: string,
  chapter: number,
  startVerse: number,
  endVerse: number,
): PassagePiece {
  return {
    index,
    book,
    chapter,
    startVerse,
    endVerse,
    sectionIndex: 0,
    attachment: "unreached",
    learnStage: 0,
    stageReps: 0,
  };
}

async function insertPack(
  fake: Fake,
  name: string,
  kind: Doc<"packs">["kind"] = "custom",
): Promise<Id<"packs">> {
  return await fake.ctx.db.insert("packs", {
    userId: USER,
    name,
    kind,
    createdAt: NOW,
    lastOpenedAt: NOW,
  });
}

async function listInPack(
  fake: Fake,
  packId: Id<"packs">,
  verseRefIds: Id<"verseRefs">[],
): Promise<void> {
  for (const [order, verseRefId] of verseRefIds.entries()) {
    await fake.ctx.db.insert("packVerses", {
      userId: USER,
      packId,
      verseRefId,
      order,
      createdAt: NOW,
    });
  }
}

function stats(fake: Fake) {
  return fake.rows("userMemoryStats")[0];
}

describe("findOrCreateVerseRefId", () => {
  it("returns the same ref for the same verse span", async () => {
    const fake = createFakeConvexCtx();
    const first = await findOrCreateVerseRefId(fake.ctx, USER, JOHN_1_1);
    expect(await findOrCreateVerseRefId(fake.ctx, USER, JOHN_1_1)).toBe(first);
    expect(fake.rows("verseRefs")).toHaveLength(1);
  });

  it("keeps a chapter-scoped ref apart from the chapter's verse 1", async () => {
    const fake = createFakeConvexCtx();
    const verseId = await findOrCreateVerseRefId(fake.ctx, USER, JOHN_1_1);
    const chapterId = await findOrCreateVerseRefId(fake.ctx, USER, {
      ...JOHN_1_1,
      scope: "chapter",
    });
    expect(chapterId).not.toBe(verseId);
  });

  it("finds a chapter-scoped ref by chapter, whatever verses are passed", async () => {
    const fake = createFakeConvexCtx();
    const chapterId = await findOrCreateVerseRefId(fake.ctx, USER, {
      ...JOHN_1_1,
      scope: "chapter",
    });
    expect(
      await findOrCreateVerseRefId(fake.ctx, USER, {
        book: "John",
        chapter: 1,
        startVerse: 4,
        endVerse: 9,
        scope: "chapter",
      }),
    ).toBe(chapterId);
  });
});

describe("memorizeSpan", () => {
  it("hearts a verse and starts it learning when not up next", async () => {
    const fake = createFakeConvexCtx();
    const added = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: false,
    });

    expect(added.result).toBe("added");
    expect(fake.rows("savedVerses")).toHaveLength(1);
    expect(
      await findVerseMemory(fake.ctx, USER, added.verseRefId),
    ).toMatchObject({ inMemory: true, isHearted: true, status: "learning" });
    expect(stats(fake)).toMatchObject({ new: 0, learning: 1, total: 1 });
  });

  it("queues an up-next verse as new", async () => {
    const fake = createFakeConvexCtx();
    const added = await memorizeSpan(fake.ctx, USER, ROMANS_8_28, NOW, {
      upNext: true,
    });

    expect(
      await findVerseMemory(fake.ctx, USER, added.verseRefId),
    ).toMatchObject({ inMemory: true, status: "new" });
    expect(stats(fake)).toMatchObject({ new: 1, learning: 0, total: 1 });
  });

  it("reuses a wider heart instead of adding a second one", async () => {
    const fake = createFakeConvexCtx();
    await heartSpanIfAbsent(fake.ctx, USER, JOHN_3_16_18, NOW);

    const added = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: false,
    });

    expect(fake.rows("savedVerses")).toHaveLength(1);
    expect(
      await findVerseMemory(fake.ctx, USER, added.verseRefId),
    ).toMatchObject({ inMemory: true, isHearted: false });
  });

  it("reports already and counts nothing for a verse already in Memory", async () => {
    const fake = createFakeConvexCtx();
    await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, { upNext: false });

    const repeat = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW + 1, {
      upNext: false,
    });

    expect(repeat.result).toBe("already");
    expect(stats(fake)).toMatchObject({ learning: 1, total: 1 });
  });

  it("resumes a stopped verse and counts it once again", async () => {
    const fake = createFakeConvexCtx();
    const first = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: false,
    });
    await stopMemorizingVerse(fake.ctx, USER, first.verseRefId, NOW + 2);
    expect(stats(fake)).toMatchObject({ learning: 0, total: 0 });

    const resumed = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW + 3, {
      upNext: false,
    });

    expect(resumed.result).toBe("resumed");
    expect(stats(fake)).toMatchObject({ learning: 1, total: 1 });
  });

  it("rejects an out-of-bounds verse span before writing any rows", async () => {
    const fake = createFakeConvexCtx();

    await expect(
      memorizeSpan(
        fake.ctx,
        USER,
        { book: "Jude", chapter: 1, startVerse: 1, endVerse: 99 },
        NOW,
        { upNext: false },
      ),
    ).rejects.toBeInstanceOf(ConvexError);

    expect(fake.rows("verseRefs")).toHaveLength(0);
    expect(fake.rows("savedVerses")).toHaveLength(0);
    expect(fake.rows("verseMemory")).toHaveLength(0);
    expect(fake.rows("userMemoryStats")).toHaveLength(0);
  });
});

describe("unheartByVerseRefId", () => {
  /** John 3:16 in Memory with its own heart, also covered by a 3:16–18 heart. */
  async function seedCoveredVerse(fake: Fake) {
    const narrow = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: false,
    });
    await heartSpanIfAbsent(fake.ctx, USER, JOHN_3_16_18, NOW);
    const widerRefId = await findOrCreateVerseRefId(
      fake.ctx,
      USER,
      JOHN_3_16_18,
    );
    return { narrowRefId: narrow.verseRefId, widerRefId };
  }

  it("keeps memorizing a verse still covered by a wider heart", async () => {
    const fake = createFakeConvexCtx();
    const { narrowRefId } = await seedCoveredVerse(fake);

    await unheartByVerseRefId(fake.ctx, USER, narrowRefId, NOW + 1);

    expect(await findVerseMemory(fake.ctx, USER, narrowRefId)).toMatchObject({
      inMemory: true,
      isHearted: false,
    });
    expect(stats(fake)).toMatchObject({ learning: 1, total: 1 });
  });

  it("stops memorizing a verse once no heart covers it", async () => {
    const fake = createFakeConvexCtx();
    const { narrowRefId, widerRefId } = await seedCoveredVerse(fake);
    await unheartByVerseRefId(fake.ctx, USER, narrowRefId, NOW + 1);

    await unheartByVerseRefId(fake.ctx, USER, widerRefId, NOW + 2);

    expect(await findVerseMemory(fake.ctx, USER, narrowRefId)).toMatchObject({
      inMemory: false,
      isHearted: false,
    });
    expect(stats(fake)).toMatchObject({ learning: 0, total: 0 });
  });

  it("removes a whole multi-chapter passage when one of its hearts is unhearted", async () => {
    const fake = createFakeConvexCtx();
    const packId = await insertPack(fake, "Romans 7–8", "scope");
    const passage = await insertPassageMemory(fake.ctx, {
      userId: USER,
      packId,
      now: NOW,
      plan: {
        status: "building",
        pieces: [
          makePiece(0, "Romans", 7, 24, 25),
          makePiece(1, "Romans", 8, 1, 4),
        ],
        schedule: initialSchedule(NOW),
      },
    });
    await ensurePassageHearts(fake.ctx, USER, passage, NOW);
    await fake.ctx.db.insert("passageReviews", {
      userId: USER,
      packId,
      passageMemoryId: passage._id,
      kind: "frontier",
      quality: "exact",
      accuracy: 100,
      createdAt: NOW,
    });
    await fake.ctx.db.insert("heldPassageAttempts", {
      userId: USER,
      packId,
      passageMemoryId: passage._id,
      quality: "close",
      accuracy: 75,
      verseScores: [],
      attemptedAt: NOW,
      tzOffsetMinutes: 0,
    });
    expect(fake.rows("savedVerses")).toHaveLength(2);
    expect(fake.rows("passageMemoryDue")).toHaveLength(1);

    const chapter7RefId = await findOrCreateVerseRefId(fake.ctx, USER, {
      book: "Romans",
      chapter: 7,
      startVerse: 24,
      endVerse: 25,
    });
    await unheartByVerseRefId(fake.ctx, USER, chapter7RefId, NOW + 10);

    expect(fake.rows("savedVerses")).toHaveLength(0);
    expect(fake.rows("passageMemory")).toHaveLength(0);
    expect(fake.rows("passageReviews")).toHaveLength(0);
    expect(fake.rows("heldPassageAttempts")).toHaveLength(0);
    expect(fake.rows("passageMemoryDue")).toHaveLength(0);
  });
});

describe("stopMemorizingPack", () => {
  /** Pack A lists John 3:16 (also in Pack B) and John 11:35 (only in A). */
  async function seedTwoPacks(fake: Fake) {
    const shared = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: false,
    });
    const exclusive = await memorizeSpan(fake.ctx, USER, JOHN_11_35, NOW, {
      upNext: true,
    });
    const packAId = await insertPack(fake, "Pack A");
    const packBId = await insertPack(fake, "Pack B");
    await listInPack(fake, packAId, [shared.verseRefId, exclusive.verseRefId]);
    await listInPack(fake, packBId, [shared.verseRefId]);
    const packA = (await fake.ctx.db.get(packAId)) as Doc<"packs">;
    return { packA, shared, exclusive };
  }

  it("deletes the pack and stops the verses only it listed", async () => {
    const fake = createFakeConvexCtx();
    const { packA, exclusive } = await seedTwoPacks(fake);

    await stopMemorizingPack(fake.ctx, USER, packA, NOW + 10);

    expect(await fake.ctx.db.get(packA._id)).toBeNull();
    expect(
      await findVerseMemory(fake.ctx, USER, exclusive.verseRefId),
    ).toMatchObject({ inMemory: false });
    expect(stats(fake)).toMatchObject({ new: 0, learning: 1, total: 1 });
  });

  it("keeps memorizing a verse another pack still lists", async () => {
    const fake = createFakeConvexCtx();
    const { packA, shared } = await seedTwoPacks(fake);

    await stopMemorizingPack(fake.ctx, USER, packA, NOW + 10);

    expect(
      await findVerseMemory(fake.ctx, USER, shared.verseRefId),
    ).toMatchObject({ inMemory: true });
  });
});

describe("releaseUnstartedVerses", () => {
  it("releases only unstarted verses that no other pack lists", async () => {
    const fake = createFakeConvexCtx();
    const unstartedAlone = await memorizeSpan(fake.ctx, USER, JOHN_3_16, NOW, {
      upNext: true,
    });
    const unstartedShared = await memorizeSpan(
      fake.ctx,
      USER,
      ROMANS_8_28,
      NOW,
      { upNext: true },
    );
    const startedAlone = await memorizeSpan(fake.ctx, USER, PSALM_23_1, NOW, {
      upNext: false,
    });
    const packAId = await insertPack(fake, "Pack A");
    const packBId = await insertPack(fake, "Pack B");
    await listInPack(fake, packBId, [unstartedShared.verseRefId]);

    const released = await releaseUnstartedVerses(
      fake.ctx,
      USER,
      packAId,
      [
        unstartedAlone.verseRefId,
        unstartedShared.verseRefId,
        startedAlone.verseRefId,
      ],
      NOW + 5,
    );

    expect(released).toEqual([unstartedAlone.verseRefId]);
    expect(
      await findVerseMemory(fake.ctx, USER, unstartedAlone.verseRefId),
    ).toMatchObject({ inMemory: false });
    expect(
      await findVerseMemory(fake.ctx, USER, unstartedShared.verseRefId),
    ).toMatchObject({ inMemory: true });
    expect(
      await findVerseMemory(fake.ctx, USER, startedAlone.verseRefId),
    ).toMatchObject({ inMemory: true });
  });
});

describe("passage start: carried-over verses, hearts, and status", () => {
  /** Psalm 23:1 already Memorized before the passage starts. */
  async function seedMemorizedVerse(fake: Fake): Promise<void> {
    const existing = await memorizeSpan(fake.ctx, USER, PSALM_23_1, NOW, {
      upNext: false,
    });
    const memory = await findVerseMemory(fake.ctx, USER, existing.verseRefId);
    await fake.ctx.db.patch(memory!._id, {
      status: "reviewing",
      learnStage: 3,
    });
  }

  async function startPsalm23(fake: Fake) {
    await heartSpanIfAbsent(fake.ctx, USER, PSALM_23, NOW);
    const packId = await insertPack(fake, "Psalm 23", "scope");
    const passage = await insertPassageMemory(fake.ctx, {
      userId: USER,
      packId,
      now: NOW,
      plan: {
        status: "building",
        pieces: [makePiece(0, "Psalms", 23, 1, 6)],
        schedule: initialSchedule(NOW),
      },
    });
    return passage;
  }

  it("reports verses already in Memory as carried over before the passage starts", async () => {
    const fake = createFakeConvexCtx();
    await seedMemorizedVerse(fake);

    const status = await loadMemorizeStartStatus(fake.ctx, USER, [PSALM_23]);

    expect(status.state).toBe("none");
    expect(status.carriedOver).toHaveLength(1);
  });

  it("links an existing whole-chapter heart to the new passage instead of adding one", async () => {
    const fake = createFakeConvexCtx();
    const passage = await startPsalm23(fake);

    expect(await ensurePassageHearts(fake.ctx, USER, passage, NOW)).toEqual({
      created: 0,
      linked: 1,
    });
    expect(fake.rows("savedVerses")).toHaveLength(1);
  });

  it("reports memorizing for the passage's span and partOf for a sub-span", async () => {
    const fake = createFakeConvexCtx();
    const passage = await startPsalm23(fake);
    await ensurePassageHearts(fake.ctx, USER, passage, NOW);

    expect(
      await loadMemorizeStartStatus(fake.ctx, USER, [PSALM_23]),
    ).toMatchObject({
      state: "memorizing",
      title: "Psalm 23",
      allHearted: true,
    });
    expect(
      await loadMemorizeStartStatus(fake.ctx, USER, [
        { book: "Psalms", chapter: 23, startVerse: 2, endVerse: 3 },
      ]),
    ).toMatchObject({ state: "partOf", title: "Psalm 23" });
  });

  it("reports nothing for another user's span", async () => {
    const fake = createFakeConvexCtx();
    const passage = await startPsalm23(fake);
    await ensurePassageHearts(fake.ctx, USER, passage, NOW);

    expect(
      await loadMemorizeStartStatus(fake.ctx, OTHER_USER, [PSALM_23]),
    ).toEqual({ state: "none", allHearted: false });
  });
});

describe("non-practice saves use server arrival time", () => {
  const SERVER = NOW;
  const DEVICE_NOW = NOW + 86_400_000;

  type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
  const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
  const memorizeHandler = handlerOf(memorize);
  const startOverHandler = handlerOf(startOver);
  const createPackHandler = handlerOf(createAndMemorize);
  const heartManyHandler = handlerOf(heartMany);

  function withAuth(fake: Fake) {
    (fake.ctx as { auth: unknown }).auth = {
      getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
    };
    return fake;
  }

  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SERVER);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ignores a device now that is a day off when memorizing a verse", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await memorizeHandler(fake.ctx, {
      spans: [JOHN_3_16],
      now: DEVICE_NOW,
    });
    expect(fake.rows("verseMemory")[0]).toMatchObject({
      createdAt: SERVER,
      dueAt: SERVER,
    });
    expect(fake.rows("savedVerses")[0]).toMatchObject({ createdAt: SERVER });
  });

  it("sets startedOverAt to server time", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await memorizeHandler(fake.ctx, {
      spans: [JOHN_3_16],
      now: DEVICE_NOW,
    });
    const verseRefId = fake.rows("verseRefs")[0]?._id;
    await startOverHandler(fake.ctx, {
      verseRefId,
      now: DEVICE_NOW,
    });
    expect(fake.rows("verseMemory")[0]).toMatchObject({
      startedOverAt: SERVER,
      dueAt: SERVER,
    });
  });

  it("creates a pack and hearts at server time", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await createPackHandler(fake.ctx, {
      name: "John",
      spans: [JOHN_3_16],
      now: DEVICE_NOW,
    });
    expect(fake.rows("packs")[0]).toMatchObject({
      createdAt: SERVER,
      lastOpenedAt: SERVER,
    });
    expect(fake.rows("verseMemory")[0]).toMatchObject({ createdAt: SERVER });
  });

  it("hearts many at server time", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await heartManyHandler(fake.ctx, {
      spans: [JOHN_3_16],
      now: DEVICE_NOW,
    });
    expect(fake.rows("savedVerses")[0]).toMatchObject({ createdAt: SERVER });
  });
});
