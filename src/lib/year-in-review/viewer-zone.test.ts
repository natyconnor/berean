import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import { loadYearMemory } from "../../../convex/lib/yearInReview";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { buildYearInReview } from "./model";
import type {
  YearInReviewInput,
  YearInReviewNote,
  YearInReviewTry,
  YearInReviewVerseMemory,
} from "./types";
import { dayLabel, monthOfDay, zonedYearRange } from "./year-range";

/**
 * An item keeps the day it was stamped with, wherever the year is viewed
 * from: every total, chart and date label has to agree on it.
 */

const LA = "America/Los_Angeles";
const TOKYO = "Asia/Tokyo";
/** Jan 1, 8 a.m. in Tokyo; still Dec 31 in Los Angeles. */
const NEW_YEAR_TOKYO = Date.parse("2025-12-31T23:00:00.000Z");
/** Dec 31, 11:30 p.m. in Los Angeles; already Jan 1 in Tokyo. */
const NEW_YEARS_EVE_LA = Date.parse("2027-01-01T07:30:00.000Z");

const ROMANS_8_28 = {
  book: "Romans",
  chapter: 8,
  startVerse: 28,
  endVerse: 28,
};

function input(over: Partial<YearInReviewInput>): YearInReviewInput {
  return {
    year: 2026,
    timeZone: LA,
    now: Date.UTC(2027, 0, 5),
    notes: [],
    links: [],
    highlights: [],
    hearts: [],
    memory: { verses: [], passages: [] },
    texts: new Map(),
    ...over,
  };
}

const tokyoNote = (over: Partial<YearInReviewNote> = {}): YearInReviewNote => ({
  id: "n1",
  createdAt: NEW_YEAR_TOKYO,
  updatedAt: NEW_YEAR_TOKYO,
  text: "I keep coming back to this promise because God has been teaching me to trust him with the year ahead, even when I cannot see it.",
  refs: [ROMANS_8_28],
  localDate: "2026-01-01",
  timeZone: TOKYO,
  ...over,
});

const review = (over: Partial<YearInReviewTry> = {}): YearInReviewTry => ({
  t: NEW_YEARS_EVE_LA,
  mode: "review",
  accuracy: 95,
  stage: 3,
  localDate: "2026-12-31",
  timeZone: LA,
  ...over,
});

const verse = (
  over: Partial<YearInReviewVerseMemory> = {},
): YearInReviewVerseMemory => ({
  id: "v1",
  ref: ROMANS_8_28,
  status: "reviewing",
  learnStage: 3,
  intervalDays: 7,
  lapses: 0,
  createdAt: Date.UTC(2026, 0, 2),
  tries: [review()],
  ...over,
});

describe("a note stamped January 1 in Tokyo, viewed from Los Angeles", () => {
  it("counts in January and reads Jan 1", () => {
    const model = buildYearInReview(input({ notes: [tokyoNote()] }));
    expect(model.totals.notes).toBe(1);
    expect(model.compass.map((m) => m.month)).toEqual([0]);
    expect(model.noteOfYear.map((n) => n.meta)).toEqual([
      "Your note on Romans 8:28 · written Jan 1",
    ]);
  });

  it("is revisited only when edited on a later day where it was written", () => {
    // 11 p.m. on Jan 1 in Tokyo: a new day in Los Angeles, not in Tokyo.
    const sameDay = Date.parse("2026-01-01T14:00:00.000Z");
    // 9 a.m. on Jan 3 in Tokyo; still Jan 2 in Los Angeles.
    const later = Date.parse("2026-01-03T00:00:00.000Z");
    const meta = (updatedAt: number) =>
      buildYearInReview(input({ notes: [tokyoNote({ updatedAt })] }))
        .noteOfYear[0]?.meta;
    expect(meta(sameDay)).toBe("Your note on Romans 8:28 · written Jan 1");
    expect(meta(later)).toBe(
      "Your note on Romans 8:28 · written Jan 1, revisited Jan 3",
    );
  });
});

describe("a verse memorized December 31 in Los Angeles, viewed from Tokyo", () => {
  const memory = {
    verses: [verse({ status: "mastered", intervalDays: 40 })],
    passages: [],
  };

  it("ends the climb at the total", () => {
    const model = buildYearInReview(input({ timeZone: TOKYO, memory }));
    expect(model.totals.memorized).toBe(1);
    expect(model.climb.at(-2)).toEqual({
      day: 363,
      memorized: 0,
      mastered: 0,
    });
    expect(model.climb.at(-1)).toEqual({
      day: 364,
      memorized: 1,
      mastered: 1,
    });
  });

  it("counts in December for the climb card", () => {
    const model = buildYearInReview(
      input({
        timeZone: TOKYO,
        memory: {
          verses: [
            ...memory.verses,
            verse({
              id: "v2",
              tries: [
                review({
                  t: Date.parse("2026-12-10T20:00:00.000Z"),
                  localDate: "2026-12-10",
                }),
              ],
            }),
          ],
          passages: [],
        },
      }),
    );
    // The climb needs verses from two months; these all count in December.
    expect(
      model.memory.memorized.map((m) => monthOfDay(2026, m.memorizedDay)),
    ).toEqual([11, 11]);
  });

  it("reads Dec 31 on the home chapter's timeline", () => {
    const notes = ["a", "b", "c"].map((id) => tokyoNote({ id }));
    const model = buildYearInReview(input({ timeZone: TOKYO, notes, memory }));
    expect(model.home?.lanes.find((l) => l.name === "Memorized")).toEqual({
      name: "Memorized",
      events: [{ day: 364, label: "Romans 8:28 memorized · Dec 31" }],
    });
  });

  it("reads Dec 31 beside the word of the year", () => {
    const texts = new Map([
      ["Romans|8|28", "And we know that for those who love God"],
    ]);
    const notes = ["a", "b", "c"].map((id) =>
      tokyoNote({ id, text: "love love love" }),
    );
    const model = buildYearInReview(
      input({ timeZone: TOKYO, notes, memory, texts }),
    );
    expect(model.word?.word).toBe("love");
    expect(model.word?.examples.verses).toEqual([
      { text: "Romans 8:28", meta: "Memorized Dec 31" },
    ]);
  });
});

it("draws the climb through a verse stamped later than today here", () => {
  // Memorized Dec 24 at 8 a.m. in Tokyo, viewed an hour later in Los Angeles.
  const t = Date.parse("2026-12-23T23:00:00.000Z");
  const model = buildYearInReview(
    input({
      now: t + 3_600_000,
      memory: {
        verses: [
          verse({
            tries: [review({ t, localDate: "2026-12-24", timeZone: TOKYO })],
          }),
        ],
        passages: [],
      },
    }),
  );
  expect(model.totals.memorized).toBe(1);
  expect(model.climb.at(-1)?.memorized).toBe(1);
});

describe("a passage memorized around New Year's", () => {
  const USER = "users:u" as Id<"users">;
  const stampLa = { localDate: "2026-12-31", timeZone: LA };

  type Attempt = {
    createdAt: number;
    kind: "frontier" | "review";
    localDate?: string;
    timeZone?: string;
  };

  /** Days (or null) the passage shows on in the 2026 and 2027 reviews. */
  async function shownOn(
    passage: { celebrationPendingAt?: number; celebratedAt?: number },
    attempts: Attempt[],
    viewerZone: string,
  ) {
    const { ctx } = createFakeConvexCtx();
    const packId = await ctx.db.insert("packs", {
      userId: USER,
      name: "Psalm 23",
      kind: "custom",
      createdAt: 0,
      lastOpenedAt: 0,
    });
    const passageMemoryId = await ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "reviewing",
      pieces: [],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 7,
      dueAt: 0,
      consecutiveCorrect: 1,
      lapses: 0,
      stageReps: 0,
      createdAt: 0,
      updatedAt: 0,
      ...passage,
    });
    for (const attempt of attempts)
      await ctx.db.insert("passageReviews", {
        userId: USER,
        packId,
        passageMemoryId,
        quality: "exact",
        accuracy: 95,
        ...attempt,
      });
    const days: (string | null)[] = [];
    for (const year of [2026, 2027]) {
      const memory = await loadYearMemory(ctx, USER, {
        year,
        viewerZone,
        range: zonedYearRange(year, viewerZone),
      });
      const model = buildYearInReview(
        input({ year, timeZone: viewerZone, memory, now: Date.UTC(2028, 0) }),
      );
      const shown = model.memory.passages[0];
      days.push(shown ? dayLabel(year, shown.memorizedDay) : null);
    }
    return days;
  }

  const completing: Attempt = {
    createdAt: NEW_YEARS_EVE_LA,
    kind: "frontier",
    ...stampLa,
  };

  it.each([LA, TOKYO])(
    "shows once, on the day it was completed, from %s",
    async (zone) => {
      // Finished, and the "by heart" moment is still waiting to be shown.
      expect(
        await shownOn(
          { celebrationPendingAt: NEW_YEARS_EVE_LA },
          [completing],
          zone,
        ),
      ).toEqual(["Dec 31", null]);
      // Shown seconds after finishing.
      expect(
        await shownOn(
          { celebratedAt: NEW_YEARS_EVE_LA + 5_000 },
          [completing, { createdAt: Date.UTC(2027, 0, 9), kind: "review" }],
          zone,
        ),
      ).toEqual(["Dec 31", null]);
      // Left before it was shown, and seen ten days later.
      expect(
        await shownOn(
          { celebratedAt: NEW_YEARS_EVE_LA + 10 * 86_400_000 },
          [completing],
          zone,
        ),
      ).toEqual(["Dec 31", null]);
    },
  );

  it.each([LA, TOKYO])(
    "shows an older passage only in the year of its first review, from %s",
    async (zone) => {
      // From before the moment existed, so neither celebration time is set.
      expect(
        await shownOn(
          {},
          [
            { createdAt: NEW_YEARS_EVE_LA, kind: "review", ...stampLa },
            { createdAt: Date.UTC(2027, 5, 9), kind: "review" },
          ],
          zone,
        ),
      ).toEqual(["Dec 31", null]);
    },
  );

  it("still shows a celebrated passage that has no attempts on record", async () => {
    expect(
      await shownOn({ celebratedAt: Date.UTC(2026, 5, 9, 12) }, [], LA),
    ).toEqual(["Jun 9", null]);
  });
});
