import { describe, expect, it } from "vitest";

import {
  DORMANT_SLICE_1_SEED_TOKEN,
  NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
  parsePreviewSeedTokens,
  peelPreviewOnlySeedTokens,
  resolvePreviewSeedSet,
} from "./preview-seed-set";
import {
  YEAR_IN_REVIEW_2_SEED_TOKEN,
  YEAR_IN_REVIEW_3_SEED_TOKEN,
} from "./preview-year-in-review-seed";

describe("parsePreviewSeedTokens", () => {
  it("splits comma-separated tokens and drops blanks", () => {
    expect(parsePreviewSeedTokens("john-3-16, sample-mix,,")).toEqual([
      "john-3-16",
      "sample-mix",
    ]);
  });

  it.each([undefined, "", " , ", 1, null])(
    "returns undefined for %o",
    (raw) => {
      expect(parsePreviewSeedTokens(raw)).toBeUndefined();
    },
  );
});

describe("resolvePreviewSeedSet", () => {
  it("a verse token brings only that verse, no packs", () => {
    const set = resolvePreviewSeedSet(["john-3-16"]);
    expect([...set.verseIds]).toEqual(["john-3-16"]);
    expect(set.packSlugs.size).toBe(0);
    expect(set.passagePackIds.size).toBe(0);
  });

  it("a verse pack token brings the pack and every verse it needs", () => {
    const set = resolvePreviewSeedSet(["sample-mix"]);
    expect([...set.packSlugs]).toEqual(["sample-mix"]);
    expect([...set.verseIds].sort()).toEqual(
      ["john-11-35", "psalm-23-1", "john-1-1", "john-3-16"].sort(),
    );
  });

  it("knows every verse pack slug", () => {
    const set = resolvePreviewSeedSet([
      "sample-review-queue",
      "sample-learning",
      "sample-mix",
    ]);
    expect(set.packSlugs.size).toBe(3);
  });

  it("knows the base and tester passage pack ids", () => {
    const ids = [
      "passage-ready-psalm-1",
      "passage-building-jude",
      "passage-budget-3-john",
      "passage-review-psalm-23",
      "passage-review-psalm-13",
      "passage-review-psalm-15",
      "passage-review-psalm-100",
      "passage-staleDue-psalm-131",
      "passage-staleNotDue-psalm-133",
      "passage-masteredNotDue-psalm-134",
      "passage-masteredNotDue-psalm-117",
      "passage-section-psalm-112",
      "passage-learning-refresh-psalm-121",
    ];
    const set = resolvePreviewSeedSet(ids);
    expect([...set.passagePackIds]).toEqual(ids);
    expect(set.verseIds.size).toBe(0);
  });

  it("fails on an unknown token, naming it", () => {
    expect(() => resolvePreviewSeedSet(["john-3-16", "john-99-1"])).toThrow(
      /unknown sample items: john-99-1/i,
    );
  });

  it("fails on an empty list", () => {
    expect(() => resolvePreviewSeedSet([])).toThrow();
  });
});

describe("preview-only tokens", () => {
  it("peels dormant-slice-1 from mixed lists", () => {
    expect(
      peelPreviewOnlySeedTokens([DORMANT_SLICE_1_SEED_TOKEN, "john-3-16"]),
    ).toEqual({
      dormant: true,
      notesOnly: false,
      yearInReviewSlides: null,
      rest: ["john-3-16"],
    });
    expect(peelPreviewOnlySeedTokens(["john-3-16"])).toEqual({
      dormant: false,
      notesOnly: false,
      yearInReviewSlides: null,
      rest: ["john-3-16"],
    });
  });

  it("peels notes-highlights-only from mixed lists", () => {
    expect(
      peelPreviewOnlySeedTokens([
        NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
        "john-3-16",
      ]),
    ).toEqual({
      dormant: false,
      notesOnly: true,
      yearInReviewSlides: null,
      rest: ["john-3-16"],
    });
  });

  it("peels year-in-review slide counts", () => {
    expect(peelPreviewOnlySeedTokens([YEAR_IN_REVIEW_2_SEED_TOKEN])).toEqual({
      dormant: false,
      notesOnly: false,
      yearInReviewSlides: 2,
      rest: [],
    });
    expect(peelPreviewOnlySeedTokens([YEAR_IN_REVIEW_3_SEED_TOKEN])).toEqual({
      dormant: false,
      notesOnly: false,
      yearInReviewSlides: 3,
      rest: [],
    });
  });

  it("are known tokens so mixed lists still resolve", () => {
    expect([
      ...resolvePreviewSeedSet([DORMANT_SLICE_1_SEED_TOKEN, "john-3-16"])
        .verseIds,
    ]).toEqual(["john-3-16"]);
    expect([
      ...resolvePreviewSeedSet([NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN, "john-3-16"])
        .verseIds,
    ]).toEqual(["john-3-16"]);
    expect([
      ...resolvePreviewSeedSet([YEAR_IN_REVIEW_3_SEED_TOKEN, "john-3-16"])
        .verseIds,
    ]).toEqual(["john-3-16"]);
  });
});
