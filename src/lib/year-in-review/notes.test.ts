import { describe, expect, it } from "vitest";
import { makeClock } from "./context";
import {
  buildCompass,
  buildShelf,
  countWords,
  findHomeChapter,
  homeIsSpread,
  notesPerBook,
  notesPerTestament,
  ownNoteText,
  spineHeightShare,
  waffleLayout,
  wordsColumns,
} from "./notes";
import type { YearInReviewNote, YearInReviewRef } from "./types";

const clock = makeClock(2026, "UTC", Date.UTC(2026, 11, 10));
const r = (book: string, chapter: number, v = 1): YearInReviewRef => ({
  book,
  chapter,
  startVerse: v,
  endVerse: v,
});
const note = (
  id: string,
  month: number,
  refs: YearInReviewRef[],
  text = "a b c",
): YearInReviewNote => ({
  id,
  createdAt: Date.UTC(2026, month, 5),
  updatedAt: Date.UTC(2026, month, 5),
  text,
  refs,
});

describe("note words", () => {
  it("leaves quoted verse lines out and counts words", () => {
    const text = "> For God so loved the world\nThis is what I think it means.";
    expect(ownNoteText(text)).toBe("This is what I think it means.");
    expect(countWords("It’s the road — not the end.")).toBe(6);
  });
});

describe("shelf", () => {
  it("counts a note once per book and ranks the top three", () => {
    const counts = notesPerBook([
      note("1", 0, [r("Romans", 8), r("Romans", 9)]),
      note("2", 0, [r("Romans", 8), r("John", 1)]),
      note("3", 0, [r("Psalms", 23)]),
      note("4", 0, [r("Genesis", 1)]),
    ]);
    expect(counts.get("Romans")).toBe(2);
    const shelf = buildShelf(counts, "notes");
    expect(shelf.top).toEqual(["Romans", "Genesis", "Psalms"]);
    expect(shelf.max).toBe(2);
    expect(shelf.booksUsed).toBe(4);
    expect(shelf.testaments).toEqual({
      ot: { count: 2, books: 2 },
      nt: { count: 3, books: 2 },
    });
  });

  it("counts a note once per testament for the totals", () => {
    const notes = [
      note("1", 0, [r("Romans", 8), r("John", 1)]),
      note("2", 0, [r("Genesis", 1), r("John", 1)]),
    ];
    expect(notesPerTestament(notes)).toEqual({ ot: 1, nt: 2 });
    const shelf = buildShelf(
      notesPerBook(notes),
      "notes",
      notesPerTestament(notes),
    );
    expect(shelf.testaments.nt).toEqual({ count: 2, books: 2 });
  });

  it("makes empty books uniform stubs and the busiest book full height", () => {
    expect(spineHeightShare(0, 10)).toBe(spineHeightShare(0, 3));
    expect(spineHeightShare(10, 10)).toBe(1);
    expect(spineHeightShare(1, 10)).toBeGreaterThan(spineHeightShare(0, 10));
  });
});

describe("findHomeChapter", () => {
  it("needs three notes in one chapter and reports the months", () => {
    const notes = [
      note("1", 0, [r("Romans", 8)]),
      note("2", 3, [r("Romans", 8, 28)]),
      note("3", 3, [r("John", 1)]),
    ];
    expect(findHomeChapter(notes, clock)).toBeNull();
    notes.push(note("4", 9, [r("Romans", 8, 1)]));
    const home = findHomeChapter(notes, clock);
    expect(home).toMatchObject({
      book: "Romans",
      chapter: 8,
      noteCount: 3,
      months: [0, 3, 9],
      days: 3,
    });
    expect(home?.topChapters).toEqual([
      { book: "Romans", chapter: 8, count: 3 },
      { book: "John", chapter: 1, count: 1 },
    ]);
    expect(home?.topBooks).toEqual([
      { book: "Romans", count: 3 },
      { book: "John", count: 1 },
    ]);
    expect(home && homeIsSpread(home)).toBe(true);
  });

  it("isn't spread when every note was written on one day", () => {
    const notes = [1, 2, 3, 4].map((i) => note(`n${i}`, 2, [r("Acts", 28)]));
    const home = findHomeChapter(notes, clock);
    expect(home).toMatchObject({ noteCount: 4, days: 1 });
    expect(home && homeIsSpread(home)).toBe(false);
  });
});

describe("wordsColumns", () => {
  it("brackets the total between real books, with Romans for scale", () => {
    const { columns, below, next } = wordsColumns(3000);
    expect(below?.name).toBe("Song of Solomon");
    expect(next?.name).toBe("Ephesians");
    expect(columns.map((c) => c.name)).toEqual([
      "Romans",
      "Song of Solomon",
      "Your notes",
      "Ephesians",
      "Galatians",
    ]);
  });

  it("picks the squares per row that give the biggest cells", () => {
    const tall = waffleLayout(200, 100, 400);
    const wide = waffleLayout(200, 300, 100);
    expect(wide.perRow).toBeGreaterThan(tall.perRow);
    expect(tall.cell).toBeGreaterThan(0);
  });
});

describe("buildCompass", () => {
  it("measures depth and the share of days in Memory per month", () => {
    const notes = [
      ...[1, 2, 3, 4, 5, 6].map((i) => note(`d${i}`, 0, [r("Romans", 8)])),
      ...[1, 2, 3, 4, 5, 6].map((i) => note(`w${i}`, 1, [r("Genesis", i)])),
    ];
    const compass = buildCompass(notes, clock, [0, 1, 2], [0, 1, 2, 3]);
    expect(compass).toHaveLength(2);
    expect(compass[0]).toMatchObject({
      month: 0,
      notes: 6,
      chapters: 1,
      depth: 1,
    });
    expect(compass[1]?.depth).toBeCloseTo(0.5);
    // 3 Memory days against 4 writing days.
    expect(compass[0]?.memoryShare).toBeCloseTo(3 / 7);
  });
});
