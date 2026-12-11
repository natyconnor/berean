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
