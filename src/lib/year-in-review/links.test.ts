import { describe, expect, it } from "vitest";
import { bookIndex } from "./books";
import { buildLinkGraph, refLabel, topPartners } from "./links";
import type { YearInReviewLink } from "./types";

const link = (
  a: [string, number, number],
  b: [string, number, number],
  i: number,
): YearInReviewLink => ({
  id: `l${i}`,
  a: { book: a[0], chapter: a[1], startVerse: a[2], endVerse: a[2] },
  b: { book: b[0], chapter: b[1], startVerse: b[2], endVerse: b[2] },
  createdAt: i,
  source: "link",
});

describe("buildLinkGraph", () => {
  const graph = buildLinkGraph([
    link(["Romans", 8, 28], ["Genesis", 50, 20], 3),
    link(["Romans", 8, 28], ["Jeremiah", 29, 11], 1),
    link(["Romans", 8, 28], ["Genesis", 1, 1], 2),
    link(["Psalms", 23, 1], ["John", 10, 11], 4),
  ]);

  it("orders links by date and counts each end", () => {
    expect(graph.links.map((l) => l.createdAt)).toEqual([1, 2, 3, 4]);
    expect(graph.bookCounts[bookIndex("Romans")]).toBe(3);
    expect(graph.bookCounts[bookIndex("Genesis")]).toBe(2);
    expect(graph.topBooks[0]).toBe(bookIndex("Romans"));
  });

  it("finds the most-linked verse and places it on the ring", () => {
    expect(graph.hub).toMatchObject({
      label: "Romans 8:28",
      count: 3,
      book: bookIndex("Romans"),
    });
    expect(graph.hub?.f).toBeCloseTo(7.5 / 16);
  });

  it("names the books a book links to most", () => {
    expect(topPartners(graph, bookIndex("Romans"))).toEqual([
      bookIndex("Genesis"),
      bookIndex("Jeremiah"),
    ]);
  });
});

describe("refLabel", () => {
  it("formats verses, ranges, Psalms and one-chapter books", () => {
    expect(
      refLabel({ book: "Psalms", chapter: 23, startVerse: 1, endVerse: 1 }),
    ).toBe("Psalm 23:1");
    expect(
      refLabel({ book: "Romans", chapter: 12, startVerse: 1, endVerse: 2 }),
    ).toBe("Romans 12:1–2");
    expect(
      refLabel({ book: "Jude", chapter: 1, startVerse: 24, endVerse: 24 }),
    ).toBe("Jude 24");
    expect(
      refLabel({
        book: "John",
        chapter: 3,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      }),
    ).toBe("John 3");
  });
});
