import { describe, expect, it } from "vitest";

import { enumerateScopeChapters } from "./scope-chapter-count";
import type { VerseScope } from "./verse-scope-match";

describe("enumerateScopeChapters", () => {
  it("expands a listed book with no range via getBookInfo", () => {
    expect(enumerateScopeChapters({ books: ["Jude"] })).toEqual([
      { book: "Jude", chapter: 1 },
    ]);

    const john = enumerateScopeChapters({ books: ["John"] });
    expect(john).toHaveLength(21);
    expect(john[0]).toEqual({ book: "John", chapter: 1 });
    expect(john.at(-1)).toEqual({ book: "John", chapter: 21 });
  });

  it("returns nothing for the whole corpus", () => {
    expect(enumerateScopeChapters({ books: [] })).toEqual([]);
  });

  it("uses chapterRange when present", () => {
    const john3to5: VerseScope = {
      books: ["John"],
      chapterRanges: [{ book: "John", startChapter: 3, endChapter: 5 }],
    };
    expect(enumerateScopeChapters(john3to5)).toEqual([
      { book: "John", chapter: 3 },
      { book: "John", chapter: 4 },
      { book: "John", chapter: 5 },
    ]);
  });
});
