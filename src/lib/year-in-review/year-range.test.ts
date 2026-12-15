import { describe, expect, it } from "vitest";
import { makeClock } from "./context";
import { localParts, monthStarts, zonedYearRange } from "./year-range";

describe("zonedYearRange", () => {
  it("starts at local midnight on January 1", () => {
    expect(zonedYearRange(2026, "UTC")).toEqual({
      start: Date.UTC(2026, 0, 1),
      end: Date.UTC(2027, 0, 1),
    });
    expect(zonedYearRange(2026, "America/Los_Angeles").start).toBe(
      Date.UTC(2026, 0, 1, 8),
    );
    // UTC+14: the year starts on December 31 in UTC.
    expect(zonedYearRange(2026, "Pacific/Kiritimati").start).toBe(
      Date.UTC(2025, 11, 31, 10),
    );
  });

  it("falls back to UTC for an unknown zone", () => {
    expect(zonedYearRange(2026, "Mars/Olympus").start).toBe(
      Date.UTC(2026, 0, 1),
    );
  });
});

describe("localParts", () => {
  it("reads the local day, hour and weekday", () => {
    // 2026-03-01 03:30 UTC is Feb 28, 7:30 p.m. in Los Angeles (a Saturday).
    const p = localParts(Date.UTC(2026, 2, 1, 3, 30), "America/Los_Angeles");
    expect(p).toMatchObject({
      year: 2026,
      month: 1,
      day: 28,
      hour: 19,
      weekday: 6,
    });
    expect(p.dayOfYear).toBe(58);
  });
});

describe("makeClock", () => {
  it("clamps today to the year and places other years outside it", () => {
    const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 10));
    expect(clock.today).toBe(343);
    expect(clock.day(Date.UTC(2025, 5, 1))).toBe(-1);
    expect(clock.day(Date.UTC(2027, 0, 2))).toBe(365);
    expect(makeClock(2025, "UTC", Date.UTC(2026, 0, 5)).today).toBe(364);
  });
});

it("monthStarts covers leap years", () => {
  expect(monthStarts(2028)[2]).toBe(60);
  expect(monthStarts(2026)[12]).toBe(365);
});
