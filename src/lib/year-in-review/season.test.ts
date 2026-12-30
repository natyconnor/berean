import { describe, expect, it } from "vitest";
import {
  getActiveReviewYear,
  getDefaultReviewYear,
  getMaxEligibleSettingsYear,
} from "./season";

/** Local wall time, so season math matches `Date#getMonth` / `getDate`. */
function at(year: number, month: number, day: number, hour = 12): Date {
  return new Date(year, month, day, hour, 0, 0, 0);
}

describe("getActiveReviewYear", () => {
  it("is null on Nov 30 and from Jan 15 through the rest of the year", () => {
    expect(getActiveReviewYear(at(2026, 10, 30))).toBeNull();
    expect(getActiveReviewYear(at(2027, 0, 15))).toBeNull();
    expect(getActiveReviewYear(at(2027, 2, 15))).toBeNull();
    expect(getActiveReviewYear(at(2027, 10, 30))).toBeNull();
  });

  it("is the current year from Dec 1 through Dec 31", () => {
    expect(getActiveReviewYear(at(2026, 11, 1))).toBe(2026);
    expect(getActiveReviewYear(at(2026, 11, 31))).toBe(2026);
  });

  it("is last year from Jan 1 through Jan 14", () => {
    expect(getActiveReviewYear(at(2027, 0, 1))).toBe(2026);
    expect(getActiveReviewYear(at(2027, 0, 14))).toBe(2026);
  });
});

describe("getMaxEligibleSettingsYear", () => {
  it("opens the current year on Dec 1 and keeps last year until then", () => {
    expect(getMaxEligibleSettingsYear(at(2026, 10, 30))).toBe(2025);
    expect(getMaxEligibleSettingsYear(at(2026, 11, 1))).toBe(2026);
    expect(getMaxEligibleSettingsYear(at(2026, 11, 31))).toBe(2026);
    expect(getMaxEligibleSettingsYear(at(2027, 0, 1))).toBe(2026);
    expect(getMaxEligibleSettingsYear(at(2027, 0, 14))).toBe(2026);
    expect(getMaxEligibleSettingsYear(at(2027, 0, 15))).toBe(2026);
    expect(getMaxEligibleSettingsYear(at(2027, 2, 15))).toBe(2026);
  });
});

describe("getDefaultReviewYear", () => {
  it("uses the active review year in season, otherwise the Settings max", () => {
    expect(getDefaultReviewYear(at(2026, 11, 13))).toBe(2026);
    expect(getDefaultReviewYear(at(2027, 0, 8))).toBe(2026);
    expect(getDefaultReviewYear(at(2027, 0, 15))).toBe(2026);
    expect(getDefaultReviewYear(at(2027, 2, 15))).toBe(2026);
  });
});
