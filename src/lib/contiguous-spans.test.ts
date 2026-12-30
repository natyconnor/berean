import { describe, expect, it } from "vitest";

import { scopeChaptersAreContiguous } from "./contiguous-spans";

describe("scopeChaptersAreContiguous", () => {
  it("accepts one chapter range in one book", () => {
    expect(
      scopeChaptersAreContiguous({
        books: ["Psalms"],
        chapterRanges: [{ book: "Psalms", startChapter: 1, endChapter: 1 }],
      }),
    ).toBe(true);
  });
});
