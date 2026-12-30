import { describe, expect, it } from "vitest";
import { makeClock } from "./context";
import { buildVerseHistory } from "./memory-history";
import {
  buildLadder,
  buildMemoryModel,
  buildTimeToLearn,
  climbSeries,
  findHardestWon,
  longestStreak,
  timeToLearnPhrase,
} from "./memory-stats";
import type {
  YearInReviewPassage,
  YearInReviewTry,
  YearInReviewVerseMemory,
} from "./types";

const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 10));
const day = (d: number, h = 7) => Date.UTC(2026, 0, 1 + d, h);
const learn = (d: number, stage: number): YearInReviewTry => ({
  t: day(d),
  mode: "learn",
  stage,
  accuracy: 90,
});
const review = (d: number, accuracy = 95): YearInReviewTry => ({
  t: day(d),
  mode: "review",
  stage: 3,
  accuracy,
});

function verse(
  over: Partial<YearInReviewVerseMemory> & { tries: YearInReviewTry[] },
): YearInReviewVerseMemory {
  return {
    id: "v1",
    ref: { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
    status: "reviewing",
    learnStage: 3,
    intervalDays: 7,
    ...over,
  };
}

function stamped(
  date: string,
  over: Partial<YearInReviewTry> & Pick<YearInReviewTry, "mode" | "stage">,
): YearInReviewTry {
  return {
    t: Date.parse(`${date}T20:00:00.000Z`),
    accuracy: 95,
    localDate: date,
    timeZone: "UTC",
    ...over,
  };
}

describe("buildVerseHistory", () => {
  it("dates Memorized at the graduating From-memory Learn try, not a later Review", () => {
    const h = buildVerseHistory(
      verse({
        tries: [
          learn(10, 0),
          learn(11, 2),
          learn(12, 3),
          review(14),
          review(16),
        ],
      }),
      clock,
    );
    expect(h.memorizedAt).toBe(day(12));
    expect(h.memorizedSource).toBe("learn");
    expect(h.memorizedThisYear).toBe(true);
    expect(h.startedThisYear).toBe(true);
  });

  it("falls back to the first counted Review try when there is no stage-3 Learn try", () => {
    const h = buildVerseHistory(
      verse({ tries: [learn(10, 0), learn(11, 2), review(14)] }),
      clock,
    );
    expect(h.memorizedAt).toBe(day(14));
    expect(h.memorizedSource).toBe("review");
  });

  it("uses the last From-memory Learn try when already Memorized with no Review", () => {
    const h = buildVerseHistory(
      verse({
        tries: [
          learn(10, 3),
          learn(11, 3),
          { ...review(12), mode: "practice" },
        ],
      }),
      clock,
    );
    expect(h.memorizedAt).toBe(day(11));
    expect(h.memorizedSource).toBe("learn");
  });

  it("counts a verse learned across New Year only in the year it was memorized", () => {
    // Two From memory tries: December 31, then January 1, which graduates it.
    const december = buildVerseHistory(
      verse({ learningAfterYear: true, tries: [learn(350, 0), learn(364, 3)] }),
      makeClock(2026, "UTC", day(400)),
    );
    expect(december.memorizedAt).toBeNull();
    expect(december.memorizedThisYear).toBe(false);

    const january = buildVerseHistory(
      verse({
        lastTryBeforeYearAt: day(364),
        tries: [learn(365, 3), review(370)],
      }),
      makeClock(2027, "UTC", day(400)),
    );
    expect(january.memorizedAt).toBe(day(365));
    expect(january.memorizedThisYear).toBe(true);
  });

  it("doesn't count a verse memorized before the year", () => {
    const h = buildVerseHistory(
      verse({
        firstReviewBeforeYearAt: Date.UTC(2025, 5, 1),
        lastTryBeforeYearAt: Date.UTC(2025, 11, 1),
        tries: [review(20)],
      }),
      clock,
    );
    expect(h.memorizedThisYear).toBe(false);
    expect(h.startedThisYear).toBe(false);
  });

  it("leaves a verse still learning unmemorized", () => {
    const h = buildVerseHistory(
      verse({
        status: "learning",
        tries: [learn(300, 0), learn(301, 1), learn(302, 3)],
      }),
      clock,
    );
    expect(h.memorizedAt).toBeNull();
    expect(h.memorizedThisYear).toBe(false);
  });

  it("estimates Mastered where the review gap first reached 30 days", () => {
    const h = buildVerseHistory(
      verse({
        status: "mastered",
        intervalDays: 60,
        tries: [
          learn(1, 3),
          review(2),
          review(10),
          review(25),
          review(60),
          review(100),
        ],
      }),
      clock,
    );
    expect(h.masteredAt).toBe(day(25));
    expect(h.masteredThisYear).toBe(true);
  });

  it("only gives Mastered to verses Mastered now", () => {
    const h = buildVerseHistory(
      verse({ tries: [review(2), review(40), review(41)] }),
      clock,
    );
    expect(h.masteredAt).toBeNull();
    expect(h.masteredThisYear).toBe(false);
  });

  it("leaves Mastered out of a past year when it was reached later", () => {
    const v = verse({
      status: "mastered",
      intervalDays: 60,
      tries: [learn(300, 3), review(340), review(350)],
      firstReviewAfterYearAt: day(370),
    });
    const h = buildVerseHistory(v, clock);
    expect(h.masteredAt).toBeNull();
    expect(h.masteredThisYear).toBe(false);
    expect(h.mastered).toBe(false);

    const model = buildMemoryModel(
      { verses: [v], passages: [] },
      new Map(),
      clock,
    );
    expect(model.memorized.map((m) => m.mastered)).toEqual([false]);
    expect(buildLadder(model).rungs.at(-1)).toMatchObject({
      label: "Mastered",
      count: 0,
    });
  });

  it("dates Mastered in a past year by the gap to the first Review after it", () => {
    const h = buildVerseHistory(
      verse({
        status: "mastered",
        intervalDays: 60,
        tries: [learn(300, 3), review(340), review(350)],
        firstReviewAfterYearAt: day(385),
      }),
      clock,
    );
    expect(h.masteredAt).toBe(day(350));
    expect(h.mastered).toBe(true);
  });

  it("counts the 30-day gap in calendar days, not hours", () => {
    // An evening Review, then the next one the morning it came due.
    const h = buildVerseHistory(
      verse({
        status: "mastered",
        intervalDays: 30,
        tries: [learn(300, 3), { ...review(340), t: day(340, 21) }],
        firstReviewAfterYearAt: day(370, 7),
      }),
      clock,
    );
    expect(h.masteredAt).toBe(day(340, 21));
  });
});

describe("a Mastered passage in the review", () => {
  const passage = (
    over: Partial<YearInReviewPassage> = {},
  ): YearInReviewPassage => ({
    id: "p1",
    name: "Psalm 23",
    status: "mastered",
    pieces: [{ book: "Psalms", chapter: 23, startVerse: 1, endVerse: 6 }],
    memorizedAt: day(300),
    tries: [330, 340].map((d) => ({
      t: day(d),
      kind: "review" as const,
      accuracy: 95,
    })),
    ...over,
  });
  const shownMastered = (p: YearInReviewPassage) =>
    buildMemoryModel({ verses: [], passages: [p] }, new Map(), clock)
      .passages[0]?.mastered;

  it("is Mastered in the current year as soon as it is now", () => {
    expect(shownMastered(passage())).toBe(true);
  });

  it("is Mastered in a past year only once a Review gap reached 30 days", () => {
    expect(shownMastered(passage({ firstReviewAfterYearAt: day(369) }))).toBe(
      false,
    );
    expect(shownMastered(passage({ firstReviewAfterYearAt: day(370) }))).toBe(
      true,
    );
  });
});

describe("time to learn", () => {
  const tokyo = "Asia/Tokyo";
  const ny = "America/New_York";

  function modelOf(verses: YearInReviewVerseMemory[], zone = "UTC") {
    return buildMemoryModel(
      { verses, passages: [] },
      new Map(),
      makeClock(2026, zone, Date.UTC(2026, 11, 10)),
    );
  }

  it("averages local calendar days from first practice to the graduating Learn try", () => {
    const v = verse({
      tries: [
        stamped("2026-01-01", { mode: "learn", stage: 0 }),
        stamped("2026-01-10", { mode: "learn", stage: 3 }),
        stamped("2026-01-20", { mode: "review", stage: 3 }),
      ],
    });
    const ttl = buildTimeToLearn(modelOf([v]));
    expect(ttl).toEqual({ memorizedDays: 9, masteredDays: null });
  });

  it("uses the try's local date, not the viewer's zone", () => {
    const v = verse({
      tries: [
        stamped("2026-01-01", {
          mode: "learn",
          stage: 0,
          timeZone: tokyo,
          t: Date.parse("2025-12-31T16:00:00.000Z"),
        }),
        stamped("2026-01-15", {
          mode: "learn",
          stage: 3,
          timeZone: tokyo,
          t: Date.parse("2026-01-14T16:00:00.000Z"),
        }),
      ],
    });
    const ttl = buildTimeToLearn(modelOf([v], ny));
    expect(ttl.memorizedDays).toBe(14);
  });

  it("rounds 0.4 down to the same day and 0.6 up to 1 day", () => {
    const zeros = [1, 2, 3, 4].map((n) =>
      verse({
        id: `z${n}`,
        tries: [
          stamped("2026-01-01", { mode: "learn", stage: 0 }),
          stamped("2026-01-01", { mode: "learn", stage: 3 }),
        ],
      }),
    );
    const two = verse({
      id: "two",
      tries: [
        stamped("2026-01-01", { mode: "learn", stage: 0 }),
        stamped("2026-01-03", { mode: "learn", stage: 3 }),
      ],
    });
    const three = verse({
      id: "three",
      tries: [
        stamped("2026-01-01", { mode: "learn", stage: 0 }),
        stamped("2026-01-04", { mode: "learn", stage: 3 }),
      ],
    });
    expect(buildTimeToLearn(modelOf([...zeros, two])).memorizedDays).toBe(0);
    expect(buildTimeToLearn(modelOf([...zeros, three])).memorizedDays).toBe(1);
  });

  it("skips verses that were not started this year", () => {
    const v = verse({
      lastTryBeforeYearAt: Date.UTC(2025, 11, 1),
      tries: [
        stamped("2026-02-01", { mode: "learn", stage: 3 }),
        stamped("2026-02-10", { mode: "review", stage: 3 }),
      ],
    });
    expect(buildTimeToLearn(modelOf([v])).memorizedDays).toBeNull();
  });

  it("includes Mastered only for verses started and mastered this year", () => {
    const mastered = verse({
      id: "mast",
      status: "mastered",
      intervalDays: 40,
      tries: [
        stamped("2026-01-01", { mode: "learn", stage: 0 }),
        stamped("2026-01-05", { mode: "learn", stage: 3 }),
        stamped("2026-01-06", { mode: "review", stage: 3 }),
        stamped("2026-02-10", { mode: "review", stage: 3 }),
      ],
    });
    const memoOnly = verse({
      id: "memo",
      status: "reviewing",
      tries: [
        stamped("2026-01-01", { mode: "learn", stage: 0 }),
        stamped("2026-01-03", { mode: "learn", stage: 3 }),
        stamped("2026-01-04", { mode: "review", stage: 3 }),
      ],
    });
    const ttl = buildTimeToLearn(modelOf([mastered, memoOnly]));
    // Memorized after 4 and 2 days; Mastered on day 5, when the gap hit 30 days.
    expect(ttl).toEqual({ memorizedDays: 3, masteredDays: 5 });
  });
});

describe("timeToLearnPhrase", () => {
  it("reads 0 as the same day, 1 as 1 day, and 2+ as N days", () => {
    expect(timeToLearnPhrase(0)).toBe("the same day");
    expect(timeToLearnPhrase(1)).toBe("1 day");
    expect(timeToLearnPhrase(2)).toBe("2 days");
    expect(timeToLearnPhrase(12)).toBe("12 days");
  });
});

describe("memory aggregates", () => {
  const texts = new Map([
    [
      "Romans|8|28",
      "And we know that for those who love God all things work together for good",
    ],
  ]);
  const hard = verse({
    id: "hard",
    status: "mastered",
    intervalDays: 40,
    tries: [
      learn(1, 0),
      learn(2, 1),
      learn(3, 3),
      review(4),
      review(5, 40),
      review(6, 50),
      review(8, 30),
      review(10, 97),
      review(15, 99),
    ],
  });
  const easy = verse({
    id: "easy",
    ref: { book: "John", chapter: 1, startVerse: 14, endVerse: 14 },
    tries: [learn(100, 0), learn(101, 3), review(102), review(104)],
  });
  const model = buildMemoryModel(
    { verses: [hard, easy], passages: [] },
    texts,
    clock,
  );

  it("counts memorized verses, words and tries", () => {
    expect(model.memorized.map((m) => m.id)).toEqual(["easy", "hard"]);
    expect(model.memorized.find((m) => m.id === "hard")?.words).toBe(15);
    expect(model.tries).toHaveLength(13);
    // Read steps recite nothing.
    expect(model.tries.filter((t) => t.words === 0)).toHaveLength(2);
    expect(model.practiceDays).toBe(13);
  });

  it("estimates the time from the words, though no try recorded one", () => {
    expect(model.wordsRecited).toBe(8 * 15 + 3 * 24);
    expect(model.minutes).toBe(6);
  });

  it("finds a hardest-won verse by slips", () => {
    const hw = findHardestWon(model, clock);
    expect(hw?.verse.id).toBe("hard");
    expect(hw?.slips).toBe(3);
    expect(hw?.lastStrong).toBe(2);
  });

  it("builds the climb from the graduating Learn try", () => {
    const climb = climbSeries(model, clock);
    expect(climb[2]?.memorized).toBe(0);
    expect(climb[3]?.memorized).toBe(1);
    expect(climb[101]?.memorized).toBe(2);
    expect(climb.at(-1)?.mastered).toBe(1);
    const ladder = buildLadder(model);
    expect(ladder.rungs.map((r) => r.count)).toEqual([2, 2, 2, 2, 2, 1]);
  });

  it("gives the ladder the same calendar days as the average time", () => {
    // Monday night to Wednesday morning: 1.4 days by the clock, 2 on a calendar.
    const overnight = verse({
      id: "overnight",
      tries: [
        { ...learn(10, 0), t: day(10, 21) },
        learn(11, 2),
        learn(12, 3),
        review(14),
      ],
    });
    const learned = buildMemoryModel(
      { verses: [overnight], passages: [] },
      texts,
      clock,
    );
    expect(buildTimeToLearn(learned).memorizedDays).toBe(2);
    expect(buildLadder(learned).avgDaysToMemorized).toBe(2);
  });

  it("leaves Learn steps reached after a past year out of its ladder", () => {
    const rungs = (over: Partial<YearInReviewVerseMemory>) =>
      buildLadder(
        buildMemoryModel(
          {
            verses: [
              verse({
                status: "learning",
                learnStage: 3,
                tries: [learn(350, 0), learn(351, 1)],
                ...over,
              }),
            ],
            passages: [],
          },
          texts,
          clock,
        ),
      ).rungs.map((r) => r.count);
    expect(rungs({ learningAfterYear: true })).toEqual([1, 1, 0, 0, 0, 0]);
    expect(rungs({})).toEqual([1, 1, 1, 1, 0, 0]);
  });

  it("finds the longest streak", () => {
    expect(longestStreak([true, false, true, true, true, false, true])).toEqual(
      { len: 3, start: 2 },
    );
  });
});
