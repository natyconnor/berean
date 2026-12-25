import { describe, expect, it } from "vitest";
import { makeClock } from "./context";
import {
  buildPhrases,
  colorMonths,
  findMarkedPage,
  highlightPhrase,
  pageSegments,
} from "./highlights";
import { verseKey, type YearInReviewHighlight } from "./types";

const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 1));

const text23 = [
  "The LORD is my shepherd; I shall not want.",
  "He makes me lie down in green pastures. He leads me beside still waters.",
  "He restores my soul.",
];
const texts = new Map(text23.map((t, i) => [verseKey("Psalms", 23, i + 1), t]));
texts.set(
  verseKey("Genesis", 1, 1),
  "In the beginning, God created the heavens and the earth.",
);

const hl = (
  id: string,
  book: string,
  chapter: number,
  verse: number,
  start: number,
  end: number,
  month = 0,
  color = "yellow",
): YearInReviewHighlight => ({
  id,
  book,
  chapter,
  verse,
  startOffset: start,
  endOffset: end,
  color,
  createdAt: Date.UTC(2026, month, 3 + Number(id.slice(1))),
});

describe("highlightPhrase", () => {
  it("slices the verse text by offsets, like the reader", () => {
    expect(highlightPhrase(hl("h1", "Psalms", 23, 1, 0, 23), texts)).toBe(
      "The LORD is my shepherd",
    );
    expect(highlightPhrase(hl("h2", "Psalms", 23, 2, 40, 999), texts)).toBe(
      "He leads me beside still waters.",
    );
  });

  it("waits for missing text", () => {
    expect(highlightPhrase(hl("h3", "John", 1, 1, 0, 5), texts)).toBeNull();
  });
});

describe("phrases and pages", () => {
  const list = [
    hl("h1", "Psalms", 23, 3, 0, 20, 4, "green"),
    hl("h2", "Genesis", 1, 1, 0, 16, 1),
    hl("h3", "Psalms", 23, 1, 0, 23, 7, "blue"),
    hl("h4", "Psalms", 23, 2, 40, 72, 7, "pink"),
  ];

  it("orders phrases in Bible order", () => {
    expect(buildPhrases(list, texts, clock).map((p) => p.id)).toEqual([
      "h2",
      "h3",
      "h4",
      "h1",
    ]);
  });

  it("finds the chapter marked most, once it has three", () => {
    expect(findMarkedPage(list)).toEqual({
      book: "Psalms",
      chapter: 23,
      count: 3,
      verses: 3,
    });
    expect(findMarkedPage(list.slice(0, 2))).toBeNull();
  });

  it("splits the page into highlighted runs with their dates", () => {
    const page = findMarkedPage(list);
    const verses = page ? pageSegments(page, list, texts, clock) : null;
    expect(verses).toHaveLength(3);
    expect(verses?.[1]?.segments).toEqual([
      { text: "He makes me lie down in green pastures. " },
      {
        text: "He leads me beside still waters.",
        color: "pink",
        highlightId: "h4",
        // Aug 7.
        day: 218,
      },
    ]);
  });

  it("stacks tiles by month in the order made", () => {
    const months = colorMonths(list, clock);
    expect(months[7]?.map((t) => t.id)).toEqual(["h3", "h4"]);
    expect(months.filter((m) => m.length).length).toBe(3);
  });
});
