import { describe, expect, it } from "vitest";
import { makeClock } from "./context";
import {
  buildVerseHistory,
  gapDaysAt,
  holdBand,
  statusAt,
} from "./memory-history";
import {
  buildLadder,
  buildMemoryModel,
  climbSeries,
  findHardestWon,
  longestStreak,
} from "./memory-stats";
import type { YirTry, YirVerseMemory } from "./types";

const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 10));
const day = (d: number, h = 7) => Date.UTC(2026, 0, 1 + d, h);
const learn = (d: number, stage: number): YirTry => ({
  t: day(d),
  mode: "learn",
  stage,
  accuracy: 90,
});
const review = (d: number, accuracy = 95): YirTry => ({
  t: day(d),
  mode: "review",
  stage: 3,
  accuracy,
});

function verse(
  over: Partial<YirVerseMemory> & { tries: YirTry[] },
): YirVerseMemory {
  return {
    id: "v1",
    ref: { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
    status: "reviewing",
    learnStage: 3,
    intervalDays: 7,
    lapses: 0,
    createdAt: day(0),
    ...over,
  };
}

describe("buildVerseHistory", () => {
  it("dates Memorized at the first counted Review try", () => {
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
    expect(h.memorizedAt).toBe(day(14));
    expect(h.memorizedSource).toBe("review");
    expect(h.memorizedThisYear).toBe(true);
    expect(h.startedThisYear).toBe(true);
  });

  it("falls back to the last Learn try at From memory", () => {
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
    expect(h.memorizedSource).toBe("learn-fallback");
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
      verse({ status: "learning", tries: [learn(300, 0), learn(301, 1)] }),
      clock,
    );
    expect(h.memorizedAt).toBeNull();
    expect(gapDaysAt(h, day(302))).toBe(0);
    expect(statusAt(h, day(302))).toBe("learn");
    expect(statusAt(h, day(200))).toBeNull();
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
    expect(statusAt(h, day(24))).toBe("memo");
    expect(statusAt(h, day(30))).toBe("mast");
    expect(gapDaysAt(h, day(50))).toBe(35);
    // After the latest try, the current interval stands in for the next gap.
    expect(gapDaysAt(h, day(120))).toBe(60);
  });

  it("only gives Mastered to verses Mastered now", () => {
    const h = buildVerseHistory(
      verse({ tries: [review(2), review(40), review(41)] }),
      clock,
    );
    expect(h.masteredAt).toBeNull();
  });
});

it("holdBand buckets gaps", () => {
  expect([0, 1, 6, 7, 14, 30, 59, 60, 200].map(holdBand)).toEqual([
    0, 1, 1, 2, 3, 4, 4, 5, 5,
  ]);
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

  it("finds a hardest-won verse by slips", () => {
    const hw = findHardestWon(model, clock);
    expect(hw?.verse.id).toBe("hard");
    expect(hw?.slips).toBe(3);
    expect(hw?.lastStrong).toBe(2);
  });

  it("builds the climb and the ladder", () => {
    const climb = climbSeries(model, clock);
    expect(climb[3]?.memorized).toBe(0);
    expect(climb[4]?.memorized).toBe(1);
    expect(climb[102]?.memorized).toBe(2);
    expect(climb.at(-1)?.mastered).toBe(1);
    const ladder = buildLadder(model);
    expect(ladder.rungs.map((r) => r.count)).toEqual([2, 2, 2, 2, 2, 1]);
  });

  it("finds the longest streak", () => {
    expect(longestStreak([true, false, true, true, true, false, true])).toEqual(
      { len: 3, start: 2 },
    );
  });
});
