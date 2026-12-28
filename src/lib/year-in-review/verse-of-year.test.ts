import { expect, it } from "vitest";
import { makeClock } from "./context";
import { buildMemoryModel } from "./memory-stats";
import type { YearInReviewLink } from "./types";
import { findVerseOfYear } from "./verse-of-year";

const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 10));

it("counts the verses it's linked to, not the links", () => {
  const verse = (book: string, chapter: number, startVerse: number) => ({
    book,
    chapter,
    startVerse,
    endVerse: startVerse,
  });
  const link = (
    id: string,
    b: YearInReviewLink["b"],
    source: YearInReviewLink["source"],
  ): YearInReviewLink => ({
    id,
    a: verse("Romans", 8, 28),
    b,
    source,
    createdAt: Date.UTC(2026, 2, 1),
  });
  const john = verse("John", 3, 16);
  const found = findVerseOfYear(
    {
      notes: [
        {
          id: "n1",
          createdAt: Date.UTC(2026, 2, 1),
          updatedAt: Date.UTC(2026, 2, 1),
          text: "Good",
          refs: [verse("Romans", 8, 28)],
        },
      ],
      highlights: [],
      hearts: [],
      links: [
        link("l1", john, "link"),
        link("l2", john, "inline"),
        link("l3", verse("Genesis", 50, 20), "inline"),
      ],
      memory: buildMemoryModel({ verses: [], passages: [] }, new Map(), clock),
    },
    clock,
  );
  expect(found?.label).toBe("Romans 8:28");
  expect(found?.evidence).toContain("Linked to 2 verses");
});
