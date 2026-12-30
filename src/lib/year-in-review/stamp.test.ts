import { describe, expect, it } from "vitest";

import type { Doc, Id } from "../../../convex/_generated/dataModel";
import {
  loadYearHighlights,
  loadYearLinks,
  loadYearMemory,
  loadYearNotes,
} from "../../../convex/lib/yearInReview";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import {
  memorizedVerse,
  ROMANS_8_28,
  yearInReviewInput,
} from "@/test/year-in-review-input";
import { makeClock } from "./context";
import { buildMemoryModel } from "./memory-stats";
import { buildYearInReview, isEmptyYear } from "./model";
import {
  calendarDaysBetween,
  stampInYear,
  stampedParts,
  widenCreatedAtRange,
} from "./stamp";
import type { YearInReviewInput, YearInReviewTry } from "./types";
import { zonedYearRange } from "./year-range";

const LA = "America/Los_Angeles";
const NY = "America/New_York";
const TOKYO = "Asia/Tokyo";
// 2026-12-31 23:30 PST = 2027-01-01 02:30 EST.
const NYE_PST = Date.parse("2027-01-01T07:30:00.000Z");
// 2026-11-05 23:30 PST = 2026-11-06 16:30 JST.
const MEMO_PST = Date.parse("2026-11-06T07:30:00.000Z");

const tryAt = (over: Partial<YearInReviewTry> = {}): YearInReviewTry => ({
  t: NYE_PST,
  mode: "review",
  accuracy: 95,
  stage: 3,
  localDate: "2026-12-31",
  timeZone: LA,
  ...over,
});

const verse = (tries: YearInReviewTry[]) => memorizedVerse({ tries });

const input = (over: Partial<YearInReviewInput> = {}) =>
  yearInReviewInput({ timeZone: NY, now: Date.UTC(2027, 0, 2), ...over });

const USER = "users:u" as Id<"users">;

/** A fake database where `USER` has Romans 8:28 in review. */
async function seedVerse(extra: Partial<Doc<"verseMemory">> = {}) {
  const fake = createFakeConvexCtx();
  const verseRefId = await fake.ctx.db.insert("verseRefs", {
    userId: USER,
    ...ROMANS_8_28,
  });
  const verseMemoryId = await fake.ctx.db.insert("verseMemory", {
    userId: USER,
    verseRefId,
    status: "reviewing",
    learnStage: 3,
    ease: 2.3,
    intervalDays: 7,
    dueAt: Date.UTC(2026, 0, 8),
    consecutiveCorrect: 4,
    lapses: 0,
    inMemory: true,
    createdAt: Date.UTC(2025, 0, 1),
    ...extra,
  });
  const addTry = (
    row: Pick<Doc<"verseMemoryReviews">, "createdAt"> &
      Partial<Doc<"verseMemoryReviews">>,
  ) =>
    fake.ctx.db.insert("verseMemoryReviews", {
      userId: USER,
      verseRefId,
      verseMemoryId,
      quality: "exact",
      accuracy: 95,
      stage: 3,
      mode: "review",
      ...row,
    });
  /** The 2026 review's Memory data, viewed from New York. */
  const load2026 = () =>
    loadYearMemory(fake.ctx, USER, {
      year: 2026,
      viewerZone: NY,
      range: zonedYearRange(2026, NY),
    });
  return { fake, addTry, load2026 };
}

describe("calendarDaysBetween", () => {
  it("parses YYYY-MM-DD at UTC midnight so a DST night is still one calendar day", () => {
    expect(calendarDaysBetween("2026-03-07", "2026-03-08")).toBe(1);
    expect(calendarDaysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(calendarDaysBetween("2026-01-01", "2026-01-01")).toBe(0);
  });
});

describe("stampInYear", () => {
  it("keeps a California New Year's Eve try in 2026 from New York", () => {
    expect(stampInYear(tryAt(), 2026, NY)).toBe(true);
    expect(stampInYear(tryAt(), 2027, NY)).toBe(false);
    expect(stampedParts(tryAt(), NY)).toMatchObject({
      year: 2026,
      month: 11,
      day: 31,
      key: "2026-12-31",
    });
  });
});

describe("year in review stamps", () => {
  it("places practice days, hours and streak by the try's zone, not the viewer's", () => {
    const model = buildMemoryModel(
      { verses: [verse([tryAt()])], passages: [] },
      new Map(),
      makeClock(2026, NY, Date.UTC(2027, 0, 2)),
    );
    expect(model.practiceDays).toBe(1);
    expect(model.dayCounts[364]).toBe(1);
    expect(model.streak).toEqual({ len: 1, start: 364 });
    expect(model.hours[23]).toBe(1);
  });

  it("keeps a stamped note in the year after the viewer zone would move it", () => {
    const model = buildYearInReview(
      input({
        notes: [
          {
            id: "n1",
            createdAt: NYE_PST,
            updatedAt: NYE_PST,
            text: "watchnight",
            refs: [
              { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
            ],
            localDate: "2026-12-31",
            timeZone: LA,
          },
        ],
      }),
    );
    expect(model.totals.notes).toBe(1);
    expect(isEmptyYear(model)).toBe(false);
  });

  it("widens createdAt bounds by two days each side", () => {
    const range = zonedYearRange(2026, NY);
    const widened = widenCreatedAtRange(range);
    expect(widened.start).toBe(range.start - 2 * 86_400_000);
    expect(widened.end).toBe(range.end + 2 * 86_400_000);
    expect(range.start).toBeLessThan(NYE_PST);
    expect(range.end).toBeLessThan(NYE_PST);
    expect(widened.end).toBeGreaterThan(NYE_PST);
  });

  it("catches a UTC−12 year-end item from UTC+14 that one day would miss", () => {
    const kir = "Pacific/Kiritimati";
    const range = zonedYearRange(2026, kir);
    // 2026-12-31 23:00 in UTC−12 = 2027-01-01 11:00Z; Kiritimati 2027 starts 10:00Z.
    const item = Date.parse("2027-01-01T11:00:00.000Z");
    expect(range.end).toBeLessThan(item);
    expect(range.end + 86_400_000).toBeLessThan(item);
    expect(widenCreatedAtRange(range).end).toBeGreaterThan(item);
  });

  it("dates an unstamped try with the legacy zone across a viewer-zone change", async () => {
    const { fake, addTry, load2026 } = await seedVerse({
      createdAt: Date.UTC(2026, 0, 1),
    });
    await addTry({ createdAt: NYE_PST });
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      legacyTimeZone: LA,
      practiceBackfilledAt: NYE_PST,
      updatedAt: NYE_PST,
    });

    const memory = await load2026();
    expect(memory.verses[0]?.tries).toEqual([
      expect.objectContaining({
        t: NYE_PST,
        localDate: "2026-12-31",
        timeZone: LA,
      }),
    ]);
  });

  it("keeps first-review and last-try from before the year without scanning the whole log", async () => {
    const firstReviewAt = Date.UTC(2025, 5, 1);
    const edgeAt = Date.parse("2026-01-01T04:00:00.000Z");
    const holdAt = Date.parse("2026-01-01T04:30:00.000Z");
    const { fake, addTry, load2026 } = await seedVerse();
    for (const row of [
      { createdAt: firstReviewAt, mode: "review" as const },
      { createdAt: Date.UTC(2025, 8, 1), mode: "learn" as const },
      { createdAt: edgeAt, mode: "learn" as const },
      {
        createdAt: holdAt,
        mode: "review" as const,
        holdSchedule: true as const,
      },
    ]) {
      await addTry(row);
    }
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      legacyTimeZone: LA,
      practiceBackfilledAt: edgeAt,
      updatedAt: edgeAt,
    });

    const memory = await load2026();
    expect(memory.verses[0]?.firstReviewBeforeYearAt).toBe(firstReviewAt);
    expect(memory.verses[0]?.firstReviewBeforeYearLocalDate).toBe("2025-05-31");
    expect(memory.verses[0]?.firstReviewBeforeYearTimeZone).toBe(LA);
    expect(memory.verses[0]?.lastTryBeforeYearAt).toBe(edgeAt);
    expect(memory.verses[0]?.lastTryBeforeYearLocalDate).toBe("2025-12-31");
    expect(memory.verses[0]?.lastTryBeforeYearTimeZone).toBe(LA);
    expect(memory.verses[0]?.tries).toEqual([]);
  });

  it("sends the first counted Review after the year", async () => {
    const firstAfter = Date.UTC(2027, 0, 20);
    const { addTry, load2026 } = await seedVerse({
      status: "mastered",
      intervalDays: 60,
      dueAt: Date.UTC(2027, 3, 1),
      createdAt: Date.UTC(2026, 10, 1),
      lastReviewedAt: Date.UTC(2027, 1, 1),
    });
    for (const row of [
      { createdAt: Date.UTC(2026, 11, 15), mode: "review" as const },
      { createdAt: Date.UTC(2027, 0, 5), mode: "learn" as const },
      {
        createdAt: Date.UTC(2027, 0, 10),
        mode: "review" as const,
        holdSchedule: true as const,
      },
      { createdAt: firstAfter, mode: "review" as const },
      { createdAt: Date.UTC(2027, 1, 1), mode: "review" as const },
    ]) {
      await addTry(row);
    }

    const memory = await load2026();
    expect(memory.verses[0]?.firstReviewAfterYearAt).toBe(firstAfter);
    // The January 5 Learn try came before it.
    expect(memory.verses[0]?.learningAfterYear).toBe(true);
    expect(memory.verses[0]?.tries).toHaveLength(1);
  });

  it("does not treat an edge try stamped into the year as before-year", async () => {
    const firstReviewAt = Date.UTC(2025, 5, 1);
    const edgeAt = Date.parse("2026-01-01T04:00:00.000Z");
    const { fake, addTry, load2026 } = await seedVerse();
    await addTry({ createdAt: firstReviewAt });
    await addTry({ createdAt: edgeAt, localDate: "2026-01-01", timeZone: NY });
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      practiceBackfilledAt: edgeAt,
      updatedAt: edgeAt,
    });

    const memory = await load2026();
    expect(memory.verses[0]?.firstReviewBeforeYearAt).toBe(firstReviewAt);
    expect(memory.verses[0]?.lastTryBeforeYearAt).toBe(firstReviewAt);
    expect(memory.verses[0]?.tries).toEqual([
      expect.objectContaining({ t: edgeAt, localDate: "2026-01-01" }),
    ]);
  });

  it("keeps Memorized <date> on the try's stamp from Los Angeles and Tokyo", () => {
    const v = verse([
      tryAt({
        t: MEMO_PST,
        localDate: "2026-11-05",
        timeZone: LA,
      }),
    ]);
    for (const zone of [LA, TOKYO]) {
      const model = buildYearInReview(
        input({
          timeZone: zone,
          now: Date.UTC(2026, 11, 15),
          memory: { verses: [v], passages: [] },
        }),
      );
      expect(model.verse?.evidence).toContain("Memorized Nov 5");
    }
  });

  it("keeps a midnight-edge link and heart on the same date from another zone", () => {
    const link = {
      id: "l1",
      a: { book: "John", chapter: 1, startVerse: 1, endVerse: 1 },
      b: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
      createdAt: NYE_PST,
      source: "link" as const,
      localDate: "2026-12-31",
      timeZone: LA,
    };
    const heart = {
      ref: { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
      createdAt: NYE_PST,
      localDate: "2026-12-31",
      timeZone: LA,
    };
    for (const zone of [LA, TOKYO]) {
      const model = buildYearInReview(
        input({ timeZone: zone, links: [link], hearts: [heart] }),
      );
      expect(model.totals.links).toBe(1);
      expect(model.totals.hearts).toBe(1);
      expect(isEmptyYear(model)).toBe(false);
      expect(stampedParts(link, zone)).toMatchObject({
        year: 2026,
        day: 31,
        key: "2026-12-31",
      });
      expect(stampedParts(heart, zone)).toMatchObject({
        year: 2026,
        day: 31,
        key: "2026-12-31",
      });
    }
  });

  it("places unstamped links and hearts with the legacy zone", async () => {
    const fake = createFakeConvexCtx();
    const USER = "users:u" as Id<"users">;
    const refA = await fake.ctx.db.insert("verseRefs", {
      userId: USER,
      book: "John",
      chapter: 1,
      startVerse: 1,
      endVerse: 1,
    });
    const refB = await fake.ctx.db.insert("verseRefs", {
      userId: USER,
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
    const linkId = await fake.ctx.db.insert("verseLinks", {
      userId: USER,
      verseRefId1: refA,
      verseRefId2: refB,
    });
    fake.setCreationTime(linkId, NYE_PST);
    await fake.ctx.db.insert("savedVerses", {
      userId: USER,
      verseRefId: refA,
      book: "John",
      chapter: 1,
      createdAt: NYE_PST,
    });
    await fake.ctx.db.insert("userTimeState", {
      userId: USER,
      lastTimeZone: NY,
      legacyTimeZone: LA,
      practiceBackfilledAt: NYE_PST,
      updatedAt: NYE_PST,
    });

    const bound = {
      year: 2026,
      viewerZone: NY,
      range: zonedYearRange(2026, NY),
    };
    const links = await loadYearLinks(fake.ctx, USER, bound);
    const { hearts } = await loadYearHighlights(fake.ctx, USER, bound);
    expect(links).toEqual([
      expect.objectContaining({
        createdAt: NYE_PST,
        localDate: "2026-12-31",
        timeZone: LA,
      }),
    ]);
    expect(hearts).toEqual([
      expect.objectContaining({
        createdAt: NYE_PST,
        localDate: "2026-12-31",
        timeZone: LA,
      }),
    ]);
  });

  it("finds a Mastered passage's first Review after the year", async () => {
    const fake = createFakeConvexCtx();
    const packId = await fake.ctx.db.insert("packs", {
      userId: USER,
      name: "Psalm 23",
      kind: "custom",
      createdAt: 0,
      lastOpenedAt: 0,
    });
    const passageMemoryId = await fake.ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "mastered",
      pieces: [],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 30,
      dueAt: 0,
      consecutiveCorrect: 5,
      lapses: 0,
      stageReps: 0,
      lastSessionAt: Date.UTC(2027, 2, 1),
      celebratedAt: Date.UTC(2026, 9, 1),
      createdAt: 0,
      updatedAt: 0,
    });
    const firstAfter = Date.UTC(2027, 0, 20);
    const attempts = [
      { createdAt: Date.UTC(2027, 2, 1), kind: "review" as const },
      { createdAt: firstAfter, kind: "review" as const },
      { createdAt: Date.UTC(2027, 0, 10), kind: "rope" as const },
      { createdAt: Date.UTC(2026, 11, 20), kind: "review" as const },
    ];
    for (const attempt of attempts)
      await fake.ctx.db.insert("passageReviews", {
        userId: USER,
        packId,
        passageMemoryId,
        quality: "exact",
        accuracy: 95,
        ...attempt,
      });
    const load = (year: number) =>
      loadYearMemory(fake.ctx, USER, {
        year,
        viewerZone: NY,
        range: zonedYearRange(year, NY),
      });

    expect((await load(2026)).passages[0]?.firstReviewAfterYearAt).toBe(
      firstAfter,
    );
    expect(
      (await load(2027)).passages[0]?.firstReviewAfterYearAt,
    ).toBeUndefined();
  });

  it("loads notes and highlights from the year only", async () => {
    const fake = createFakeConvexCtx();
    for (const createdAt of [Date.UTC(2025, 5, 1), NYE_PST]) {
      await fake.ctx.db.insert("notes", {
        userId: USER,
        content: "All things",
        tags: [],
        createdAt,
        updatedAt: createdAt,
        timeZone: LA,
      });
      await fake.ctx.db.insert("highlights", {
        userId: USER,
        book: "Romans",
        chapter: 8,
        verse: 28,
        color: "yellow",
        startOffset: 0,
        endOffset: 5,
        createdAt,
        timeZone: LA,
      });
    }
    const bound = {
      year: 2026,
      viewerZone: NY,
      range: zonedYearRange(2026, NY),
    };
    const notes = await loadYearNotes(fake.ctx, USER, bound);
    const { highlights } = await loadYearHighlights(fake.ctx, USER, bound);
    expect(notes.map((n) => n.createdAt)).toEqual([NYE_PST]);
    expect(highlights.map((h) => h.createdAt)).toEqual([NYE_PST]);
  });
});
