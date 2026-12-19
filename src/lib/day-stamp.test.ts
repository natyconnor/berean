import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Doc, Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { create as createHighlight } from "../../convex/highlights";
import {
  applyHeldRow,
  commitCountedReview,
  replaceHeldForVerse,
} from "../../convex/lib/heldVerseAttempts";
import {
  applyHeldPassageById,
  holdPassageMiss,
} from "../../convex/lib/heldPassageAttempts";
import {
  acceptedStampFor,
  acceptedTime,
  countPracticeDay,
  isRetryOfClientNow,
  recordDeviceCheckIn,
  rememberTimeZone,
  stampFor,
} from "../../convex/lib/dayStamp";
import { insertPassageReview } from "../../convex/lib/passageMemory";
import { create as createNote, update as updateNote } from "../../convex/notes";
import { checkIn } from "../../convex/serverClock";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { createPlainTextNoteBody } from "../../convex/lib/noteContent";
import { zonedDateKey } from "./day-time";
import { DAY_MS } from "./memory-scheduler";

const USER = "users:u1" as Id<"users">;
const VERSE_REF = "verseRefs:v1" as Id<"verseRefs">;
const TZ = "America/Los_Angeles";
const DEVICE = "device-1";
// 2026-07-12 04:30 UTC = Saturday 2026-07-11 21:30 PDT.
const SAT_NIGHT_PDT = Date.parse("2026-07-12T04:30:00.000Z");
const SUN_PDT = SAT_NIGHT_PDT + DAY_MS;
const CHECK_IN_AT = SAT_NIGHT_PDT - 60_000;
const SERVER_NOW = SAT_NIGHT_PDT + 10_000;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;

function handlerOf(fn: unknown): Handler {
  return (fn as { _handler: Handler })._handler;
}

const checkInHandler = handlerOf(checkIn);
const createNoteHandler = handlerOf(createNote);
const updateNoteHandler = handlerOf(updateNote);
const createHighlightHandler = handlerOf(createHighlight);

function withAuth(fake: ReturnType<typeof createFakeConvexCtx>) {
  (fake.ctx as { auth: unknown }).auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
  };
  return fake;
}

async function seedDueReviewMemory(
  fake: ReturnType<typeof createFakeConvexCtx>,
): Promise<Doc<"verseMemory">> {
  const id = await fake.ctx.db.insert("verseMemory", {
    userId: USER,
    verseRefId: VERSE_REF,
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 7,
    dueAt: SAT_NIGHT_PDT - DAY_MS,
    consecutiveCorrect: 4,
    lapses: 0,
    earlyReviewApplied: false,
    inMemory: true,
    isHearted: true,
    createdAt: SAT_NIGHT_PDT - 30 * DAY_MS,
  });
  await fake.ctx.db.insert("userMemoryStats", {
    userId: USER,
    new: 0,
    learning: 0,
    reviewing: 1,
    mastered: 0,
    total: 1,
    updatedAt: SAT_NIGHT_PDT - DAY_MS,
  });
  return (await fake.ctx.db.get(id)) as Doc<"verseMemory">;
}

const BACKSTOP = "backstop" as never;

describe("acceptedTime", () => {
  const checkInRow = { checkedInAt: CHECK_IN_AT };

  it("uses server time when doneAt is before the check-in", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: CHECK_IN_AT - 1,
        checkIn: checkInRow,
      }),
    ).toBe(SERVER_NOW);
  });

  it("uses server time when doneAt equals the check-in", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: CHECK_IN_AT,
        checkIn: checkInRow,
      }),
    ).toBe(SERVER_NOW);
  });

  it("uses doneAt when it is between the check-in and now", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: CHECK_IN_AT + 1,
        checkIn: checkInRow,
      }),
    ).toBe(CHECK_IN_AT + 1);
  });

  it("uses server time when doneAt equals now", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: SERVER_NOW,
        checkIn: checkInRow,
      }),
    ).toBe(SERVER_NOW);
  });

  it("uses server time when doneAt is after now", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: SERVER_NOW + 1,
        checkIn: checkInRow,
      }),
    ).toBe(SERVER_NOW);
  });

  it("uses server time when doneAt is missing", () => {
    expect(acceptedTime({ serverNow: SERVER_NOW, checkIn: checkInRow })).toBe(
      SERVER_NOW,
    );
  });

  it("uses server time when there is no check-in row", () => {
    expect(
      acceptedTime({
        serverNow: SERVER_NOW,
        doneAt: CHECK_IN_AT + 1,
        checkIn: null,
      }),
    ).toBe(SERVER_NOW);
  });
});

describe("acceptedStampFor", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns at and localDate from the same accepted moment", async () => {
    const fake = createFakeConvexCtx();
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, CHECK_IN_AT);
    const doneAt = CHECK_IN_AT + 5_000;
    const stamp = await acceptedStampFor(fake.ctx, USER, {
      timeZone: TZ,
      deviceId: DEVICE,
      doneAt,
    });
    expect(stamp.at).toBe(doneAt);
    expect(stamp.localDate).toBe(zonedDateKey(doneAt, TZ));
    expect(stamp.timeZone).toBe(TZ);
    const wrapped = await stampFor(fake.ctx, USER, {
      timeZone: TZ,
      deviceId: DEVICE,
      doneAt,
    });
    expect(wrapped).toEqual({
      localDate: stamp.localDate,
      timeZone: stamp.timeZone,
    });
  });

  it("uses server time online even when the device clock is a day ahead", async () => {
    const fake = createFakeConvexCtx();
    const stamp = await acceptedStampFor(fake.ctx, USER, {
      timeZone: TZ,
      doneAt: SERVER_NOW + DAY_MS,
    });
    expect(stamp.at).toBe(SERVER_NOW);
    expect(stamp.localDate).toBe(zonedDateKey(SERVER_NOW, TZ));
  });
});

describe("isRetryOfClientNow", () => {
  it("matches clientNow on new rows and createdAt on pre-deploy rows", () => {
    expect(isRetryOfClientNow({ createdAt: 10, clientNow: 20 }, 20)).toBe(true);
    expect(isRetryOfClientNow({ createdAt: 10, clientNow: 20 }, 10)).toBe(
      false,
    );
    expect(isRetryOfClientNow({ createdAt: 20 }, 20)).toBe(true);
    expect(isRetryOfClientNow({ createdAt: 20 }, 10)).toBe(false);
  });
});

describe("stampFor late-save and reconnect order", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses doneAt after a newer check-in because previousCheckedInAt is earlier", async () => {
    const fake = createFakeConvexCtx();
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, CHECK_IN_AT);
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, SERVER_NOW - 1);
    const doneAt = CHECK_IN_AT + 5_000;
    const stamp = await stampFor(fake.ctx, USER, {
      timeZone: TZ,
      deviceId: DEVICE,
      doneAt,
    });
    expect(stamp.localDate).toBe(zonedDateKey(doneAt, TZ));
    expect(stamp.timeZone).toBe(TZ);
  });

  it("uses server time when deviceId is missing even if doneAt would pass", async () => {
    const fake = createFakeConvexCtx();
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, CHECK_IN_AT);
    const stamp = await stampFor(fake.ctx, USER, {
      timeZone: TZ,
      doneAt: CHECK_IN_AT + 1,
    });
    expect(stamp.localDate).toBe(zonedDateKey(SERVER_NOW, TZ));
  });

  it("falls back to the last known zone when none is sent", async () => {
    const fake = createFakeConvexCtx();
    await rememberTimeZone(fake.ctx, USER, TZ, SERVER_NOW);
    const stamp = await stampFor(fake.ctx, USER, {});
    expect(stamp.timeZone).toBe(TZ);
    expect(stamp.localDate).toBe(zonedDateKey(SERVER_NOW, TZ));
  });

  it("dates an online save from server time when the device clock is a day ahead", async () => {
    const fake = createFakeConvexCtx();
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, CHECK_IN_AT);
    const stamp = await stampFor(fake.ctx, USER, {
      timeZone: TZ,
      deviceId: DEVICE,
      doneAt: SERVER_NOW + DAY_MS,
    });
    expect(stamp.localDate).toBe(zonedDateKey(SERVER_NOW, TZ));
  });
});

describe("stamps on practice, notes and highlights", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SAT_NIGHT_PDT);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stamps a verse try into userPracticeDays and not the old per-zone totals", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);

    await commitCountedReview(fake.ctx, memory, {
      quality: "exact",
      accuracy: 90,
      stage: 3,
      mode: "review",
      now: SAT_NIGHT_PDT,
      timeZone: TZ,
    });

    const reviews = fake.rows("verseMemoryReviews");
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({
      localDate: "2026-07-11",
      timeZone: TZ,
      createdAt: SAT_NIGHT_PDT,
    });
    expect(fake.rows("userPracticeDays")).toEqual([
      expect.objectContaining({
        localDate: "2026-07-11",
        count: 1,
        accuracyCount: 1,
        accuracySum: 90,
      }),
    ]);
  });

  it("stamps a passage try", async () => {
    const fake = createFakeConvexCtx();
    const packId = await fake.ctx.db.insert("packs", {
      userId: USER,
      name: "John",
      kind: "scope",
      createdAt: SAT_NIGHT_PDT,
      lastOpenedAt: SAT_NIGHT_PDT,
    });
    const passageMemoryId = await fake.ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "building",
      pieces: [],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 1,
      dueAt: SAT_NIGHT_PDT,
      consecutiveCorrect: 0,
      lapses: 0,
      stageReps: 0,
      createdAt: SAT_NIGHT_PDT,
      updatedAt: SAT_NIGHT_PDT,
    });

    await insertPassageReview(fake.ctx, {
      userId: USER,
      packId,
      passageMemoryId,
      kind: "frontier",
      quality: "exact",
      accuracy: 100,
      now: SAT_NIGHT_PDT,
      timeZone: TZ,
    });

    expect(fake.rows("passageReviews")[0]).toMatchObject({
      localDate: "2026-07-11",
      timeZone: TZ,
    });
    expect(fake.rows("userPracticeDays")).toEqual([
      expect.objectContaining({
        localDate: "2026-07-11",
        count: 1,
        accuracyCount: 0,
      }),
    ]);
  });

  it("keeps a held miss's hold date when applied the next day", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const heldId = await replaceHeldForVerse(fake.ctx, {
      userId: USER,
      verseRefId: VERSE_REF,
      verseMemoryId: memory._id,
      quality: "off",
      accuracy: 35,
      answer: "wrong",
      attemptedAt: SAT_NIGHT_PDT,
      stage: 3,
      mode: "review",
      timeZone: TZ,
    });
    const held = (await fake.ctx.db.get(heldId)) as Doc<"heldVerseAttempts">;
    expect(held.localDate).toBe("2026-07-11");

    vi.spyOn(Date, "now").mockReturnValue(SUN_PDT);
    await applyHeldRow(fake.ctx, held);

    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      localDate: "2026-07-11",
      timeZone: TZ,
      createdAt: SAT_NIGHT_PDT,
    });
  });

  it("keeps a held passage miss's hold date when applied the next day", async () => {
    const fake = createFakeConvexCtx();
    const packId = await fake.ctx.db.insert("packs", {
      userId: USER,
      name: "John",
      kind: "scope",
      createdAt: SAT_NIGHT_PDT,
      lastOpenedAt: SAT_NIGHT_PDT,
    });
    const passageId = await fake.ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "reviewing",
      pieces: [],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 2,
      dueAt: SAT_NIGHT_PDT - 1,
      consecutiveCorrect: 4,
      lapses: 0,
      stageReps: 0,
      createdAt: SAT_NIGHT_PDT - 30 * DAY_MS,
      updatedAt: SAT_NIGHT_PDT - DAY_MS,
    });
    const row = (await fake.ctx.db.get(passageId)) as Doc<"passageMemory">;
    const heldId = await holdPassageMiss(
      fake.ctx,
      row,
      {
        quality: "close",
        accuracy: 65,
        verseScores: [{ chapter: 1, verse: 1, accuracy: 65 }],
        attemptedAt: SAT_NIGHT_PDT,
        tzOffsetMinutes: 0,
        timeZone: TZ,
      },
      BACKSTOP,
    );
    expect(fake.rows("heldPassageAttempts")[0]).toMatchObject({
      localDate: "2026-07-11",
    });

    vi.spyOn(Date, "now").mockReturnValue(SUN_PDT);
    await applyHeldPassageById(fake.ctx, heldId, USER);
    expect(fake.rows("passageReviews")[0]).toMatchObject({
      localDate: "2026-07-11",
      createdAt: SAT_NIGHT_PDT,
    });
  });

  it("stamps a new note and leaves the stamp on edit", async () => {
    const fake = withAuth(createFakeConvexCtx());
    const noteId = (await createNoteHandler(fake.ctx, {
      body: createPlainTextNoteBody("hello"),
      tags: [],
      timeZone: TZ,
    })) as Id<"notes">;
    expect(fake.rows("notes")[0]).toMatchObject({
      localDate: "2026-07-11",
      timeZone: TZ,
    });

    vi.spyOn(Date, "now").mockReturnValue(SUN_PDT);
    await updateNoteHandler(fake.ctx, {
      id: noteId,
      body: createPlainTextNoteBody("edited"),
    });
    expect(fake.rows("notes")[0]).toMatchObject({
      content: "edited",
      localDate: "2026-07-11",
      timeZone: TZ,
    });
  });

  it("stamps a new highlight", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await createHighlightHandler(fake.ctx, {
      book: "John",
      chapter: 1,
      verse: 1,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      timeZone: TZ,
    });
    expect(fake.rows("highlights")[0]).toMatchObject({
      localDate: "2026-07-11",
      timeZone: TZ,
    });
  });
});

describe("countPracticeDay", () => {
  it("does not double-count the same try", async () => {
    const fake = createFakeConvexCtx();
    await countPracticeDay(fake.ctx, USER, "2026-07-11", { accuracy: 80 });
    await countPracticeDay(fake.ctx, USER, "2026-07-11", { accuracy: 90 });
    expect(fake.rows("userPracticeDays")).toEqual([
      expect.objectContaining({
        localDate: "2026-07-11",
        count: 2,
        accuracySum: 170,
        accuracyCount: 2,
      }),
    ]);
  });
});

describe("serverClock.checkIn", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("records the previous check-in when the device checks in again", async () => {
    const fake = withAuth(createFakeConvexCtx());
    await checkInHandler(fake.ctx, { deviceId: DEVICE, timeZone: TZ });
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW + 5_000);
    const result = await checkInHandler(fake.ctx, { deviceId: DEVICE });
    expect(result).toEqual({ serverNow: SERVER_NOW + 5_000 });
    expect(fake.rows("deviceCheckIns")).toEqual([
      expect.objectContaining({
        deviceId: DEVICE,
        checkedInAt: SERVER_NOW + 5_000,
        previousCheckedInAt: SERVER_NOW,
      }),
    ]);
    expect(fake.rows("userTimeState")[0]).toMatchObject({
      lastTimeZone: TZ,
    });
    expect(fake.scheduled).toEqual([]);
  });
});

describe("practice tries use accepted time", () => {
  const deviceNow = SERVER_NOW + DAY_MS;

  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(SERVER_NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("schedules from server time online, the same moment as localDate", async () => {
    const fake = createFakeConvexCtx();
    const memory = await seedDueReviewMemory(fake);
    const stamp = await acceptedStampFor(fake.ctx, USER, { timeZone: TZ });
    expect(stamp.at).toBe(SERVER_NOW);

    await commitCountedReview(fake.ctx, memory, {
      quality: "exact",
      accuracy: 90,
      stage: 3,
      mode: "review",
      now: stamp.at,
      clientNow: deviceNow,
      timeZone: TZ,
      stamp,
    });

    const review = fake.rows("verseMemoryReviews")[0];
    expect(review).toMatchObject({
      createdAt: stamp.at,
      clientNow: deviceNow,
      localDate: stamp.localDate,
    });
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      lastReviewedAt: stamp.at,
    });
  });

  it("schedules from doneAt on a late save, the same moment as localDate", async () => {
    const fake = createFakeConvexCtx();
    await recordDeviceCheckIn(fake.ctx, USER, DEVICE, CHECK_IN_AT);
    const memory = await seedDueReviewMemory(fake);
    const doneAt = CHECK_IN_AT + 5_000;
    const stamp = await acceptedStampFor(fake.ctx, USER, {
      timeZone: TZ,
      deviceId: DEVICE,
      doneAt,
    });
    expect(stamp.at).toBe(doneAt);
    expect(stamp.localDate).toBe(zonedDateKey(doneAt, TZ));

    await commitCountedReview(fake.ctx, memory, {
      quality: "exact",
      accuracy: 90,
      stage: 3,
      mode: "review",
      now: stamp.at,
      clientNow: deviceNow,
      timeZone: TZ,
      stamp,
      doneAt,
      deviceId: DEVICE,
    });

    expect(fake.rows("verseMemoryReviews")[0]).toMatchObject({
      createdAt: doneAt,
      clientNow: deviceNow,
      localDate: stamp.localDate,
    });
    expect(await fake.ctx.db.get(memory._id)).toMatchObject({
      lastReviewedAt: doneAt,
    });
  });
});
