import { describe, expect, it } from "vitest";
import {
  bucketForecastCounts,
  computeStreak,
  countsTowardAccuracy,
  countsTowardActivity,
  isReadPrimeAttempt,
  overallAccuracy,
  type ReviewLogRow,
  zonedDayStarts,
} from "./dashboard-buckets";
import { DAY_MS, zonedDateKey } from "./day-time";

// A fixed reference "now": 2024-01-10T12:34:56Z (mid-day so day rounding matters).
const NOW = Date.UTC(2024, 0, 10, 12, 34, 56);
const TODAY = Date.UTC(2024, 0, 10);

describe("zonedDayStarts", () => {
  it("returns `days` day-starts ending today, oldest first (UTC)", () => {
    expect(zonedDayStarts(NOW, 3, "UTC")).toEqual([
      TODAY - 2 * DAY_MS,
      TODAY - DAY_MS,
      TODAY,
    ]);
  });
});

describe("zonedDayStarts / local Pacific evenings", () => {
  // Saturday 2026-07-11 21:15 PDT = Sunday 2026-07-12 04:15 UTC
  const saturdayEveningPdt = Date.parse("2026-07-12T04:15:00.000Z");
  const pacific = "America/Los_Angeles";

  it("ends the heatmap window on local today, not UTC today", () => {
    const starts = zonedDayStarts(saturdayEveningPdt, 3, pacific);
    expect(starts.map((s) => zonedDateKey(s, pacific))).toEqual([
      "2026-07-09",
      "2026-07-10",
      "2026-07-11",
    ]);
  });
});

describe("isReadPrimeAttempt", () => {
  it("matches only learn-mode stage 0", () => {
    expect(isReadPrimeAttempt({ mode: "learn", stage: 0 })).toBe(true);
    expect(isReadPrimeAttempt({ mode: "learn", stage: 1 })).toBe(false);
    expect(isReadPrimeAttempt({ mode: "review", stage: 0 })).toBe(false);
    expect(isReadPrimeAttempt({})).toBe(false);
  });
});

describe("first-letters activity", () => {
  const hold: ReviewLogRow = {
    createdAt: NOW,
    accuracy: 90,
    mode: "review",
    stage: 3,
    holdSchedule: true,
  };
  const learnFirstLetters: ReviewLogRow = {
    createdAt: NOW,
    accuracy: 88,
    mode: "learn",
    stage: 1,
  };
  const refresherFromMemory: ReviewLogRow = {
    createdAt: NOW,
    accuracy: 92,
    mode: "review",
    stage: 3,
  };

  it("is false: refresher First letters do not count (Nathan, Nov 2, 10:49 AM PT)", () => {
    expect(countsTowardActivity(hold)).toBe(false);
    expect(countsTowardActivity(hold, false)).toBe(false);
    expect(countsTowardActivity(hold, true)).toBe(true);
    expect(countsTowardActivity(learnFirstLetters)).toBe(true);
    expect(countsTowardActivity(refresherFromMemory)).toBe(true);
  });

  it("never counts a First letters hold toward accuracy", () => {
    expect(countsTowardAccuracy(hold)).toBe(false);
    expect(countsTowardAccuracy(learnFirstLetters)).toBe(true);
    expect(countsTowardAccuracy(refresherFromMemory)).toBe(true);
  });

  it("never counts a learning Read prime toward accuracy", () => {
    expect(countsTowardAccuracy({ mode: "learn", stage: 0 })).toBe(false);
    expect(countsTowardAccuracy({ mode: "review", stage: 0 })).toBe(true);
  });
});

describe("bucketForecastCounts", () => {
  it("buckets upcoming dueAts and folds overdue into today", () => {
    const counts = bucketForecastCounts(
      [
        TODAY - 3 * DAY_MS, // overdue -> today
        NOW, // due now -> today
        TODAY + DAY_MS + 5000, // tomorrow
        TODAY + 2 * DAY_MS, // day after
        TODAY + 10 * DAY_MS, // outside 3-day window
      ],
      NOW,
      3,
    );
    expect(counts).toEqual([2, 1, 1]);
  });

  it("excludes verses due later today (dueAt > now) from the Today count", () => {
    const laterToday = NOW + 60 * 60 * 1000; // +1h, still the same UTC day
    const counts = bucketForecastCounts(
      [
        NOW - 1000, // overdue -> today
        laterToday, // not yet due -> kept out of Today (no calendar bucket)
      ],
      NOW,
      3,
    );
    expect(counts).toEqual([1, 0, 0]);
  });
});

describe("computeStreak", () => {
  it("counts consecutive nonzero days ending today", () => {
    expect(computeStreak([1, 0, 2, 3, 4])).toEqual({
      days: 3,
      atRisk: false,
    });
  });

  it("keeps yesterday's streak alive when today is empty", () => {
    expect(computeStreak([5, 5, 0])).toEqual({ days: 2, atRisk: true });
  });

  it("is broken when yesterday and today are both empty", () => {
    expect(computeStreak([5, 0, 0])).toEqual({ days: 0, atRisk: false });
  });

  it("is 0 for an empty window", () => {
    expect(computeStreak([0, 0, 0])).toEqual({ days: 0, atRisk: false });
  });

  it("is not at risk when today has activity", () => {
    expect(computeStreak([0, 1, 2])).toEqual({ days: 2, atRisk: false });
  });
});

describe("overallAccuracy", () => {
  it("weights day averages by review count", () => {
    const value = overallAccuracy([
      { average: 90, count: 2 },
      { average: 60, count: 1 },
      { average: null, count: 0 },
    ]);
    expect(value).toBeCloseTo((90 * 2 + 60) / 3);
  });

  it("returns null with no reviews", () => {
    expect(overallAccuracy([{ average: null, count: 0 }])).toBeNull();
  });
});
