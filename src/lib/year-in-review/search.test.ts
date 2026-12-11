import { describe, expect, it } from "vitest";
import {
  isYearInReviewSampleLocation,
  parseYearInReviewSearch,
} from "./search";

describe("parseYearInReviewSearch", () => {
  it("keeps a valid year, sample flag, profile and card", () => {
    expect(
      parseYearInReviewSearch({
        year: "2026",
        sample: "1",
        profile: "reduced",
        card: "web",
      }),
    ).toEqual({ year: 2026, sample: "1", profile: "reduced", card: "web" });
  });

  it("drops values it doesn't recognize", () => {
    expect(
      parseYearInReviewSearch({
        year: "next",
        sample: "yes",
        profile: "everyone",
        card: "<b>",
      }),
    ).toEqual({});
  });
});

describe("isYearInReviewSampleLocation", () => {
  it("matches only the sample URL", () => {
    expect(isYearInReviewSampleLocation("/year-in-review", "?sample=1")).toBe(
      true,
    );
    expect(isYearInReviewSampleLocation("/year-in-review", "?year=2026")).toBe(
      false,
    );
    expect(isYearInReviewSampleLocation("/memory", "?sample=1")).toBe(false);
  });
});
