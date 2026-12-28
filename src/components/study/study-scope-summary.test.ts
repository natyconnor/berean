import { expect, it } from "vitest";

import { formatScopeSummary, type StudyScope } from "./study-scope-summary";

const summary = (
  books: string[],
  chapterRanges?: StudyScope["chapterRanges"],
) =>
  formatScopeSummary({ books, chapterRanges, tags: [], tagMatchMode: "any" });

const sermonOnTheMount = [{ book: "Matthew", startChapter: 5, endChapter: 7 }];
const gospels = ["Matthew", "Mark", "Luke", "John"];

it("names a group of books, and says when it is narrowed to some chapters", () => {
  expect(summary(gospels)).toBe("Gospels");
  expect(summary(gospels, sermonOnTheMount)).toBe("Gospels (some chapters)");
  expect(summary([...gospels, "Acts"])).toBe("5 books");
  expect(summary([...gospels, "Acts"], sermonOnTheMount)).toBe(
    "5 books (some chapters)",
  );
});

it("lists a few books with their chapters", () => {
  expect(summary(["Matthew", "Mark"], sermonOnTheMount)).toBe(
    "Matthew 5–7, Mark",
  );
});
