import { describe, expect, it } from "vitest";
import { firstLetters, reciteHits } from "./recite";

const verse =
  "And we know that for those who love God all things work together for good".split(
    " ",
  );

describe("reciteHits", () => {
  it("matches every word of an exact recital, ignoring case and punctuation", () => {
    expect(
      reciteHits(
        verse,
        "and WE know, that for those who love God all things work together for good.".split(
          " ",
        ),
      ).size,
    ).toBe(verse.length);
  });

  it("matches words joined by a dash, however they were typed", () => {
    const dashed = "a righteous person—though perhaps".split(" ");
    for (const typed of [
      "a righteous person though perhaps",
      "a righteous person—though perhaps",
      "a righteous person - though perhaps",
    ]) {
      expect(reciteHits(dashed, typed.split(" ")).size).toBe(4);
    }
    expect(reciteHits(dashed, "a righteous person perhaps".split(" "))).toEqual(
      new Set([0, 1, 3]),
    );
  });

  it("marks only the words typed in order", () => {
    const hits = reciteHits(
      verse,
      "we know all things work for good".split(" "),
    );
    expect([...hits].map((i) => verse[i])).toEqual([
      "we",
      "know",
      "all",
      "things",
      "work",
      "for",
      "good",
    ]);
  });
});

describe("firstLetters", () => {
  it("keeps punctuation and the first letter of each word", () => {
    expect(firstLetters("And we know that, for those")).toBe("A w k t, f t");
  });
});
