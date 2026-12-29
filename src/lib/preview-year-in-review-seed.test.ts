import { describe, expect, it } from "vitest";
import {
  buildYearInReview,
  isEmptyYear,
  repeatedActivitySlideCount,
} from "./year-in-review/model";
import type { YearInReviewInput } from "./year-in-review/types";
import {
  YEAR_IN_REVIEW_DROP_NOTE_CONTENT,
  buildYearInReviewPreviewSeed,
  listableYearFromNow,
} from "./preview-year-in-review-seed";

function inputFromSeed(kind: 2 | 3, year: number): YearInReviewInput {
  const spec = buildYearInReviewPreviewSeed(kind, year);
  return {
    year,
    timeZone: spec.timeZone,
    now: Date.UTC(year, 11, 10),
    notes: spec.notes.map((note, i) => {
      const createdAt = Date.parse(`${note.localDate}T12:00:00.000Z`);
      return {
        id: `n${i}`,
        createdAt,
        updatedAt: createdAt,
        text: note.content,
        refs: [
          {
            book: spec.book,
            chapter: spec.chapter,
            startVerse: note.verse,
            endVerse: note.verse,
          },
        ],
        localDate: note.localDate,
        timeZone: spec.timeZone,
      };
    }),
    highlights: spec.highlights.map((highlight, i) => {
      const createdAt = Date.parse(`${highlight.localDate}T12:00:00.000Z`);
      return {
        id: `h${i}`,
        book: spec.book,
        chapter: spec.chapter,
        verse: highlight.verse,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt,
        localDate: highlight.localDate,
        timeZone: spec.timeZone,
      };
    }),
    links: [],
    hearts: [],
    memory: { verses: [], passages: [] },
    texts: new Map(),
  };
}

describe("year-in-review preview seed", () => {
  it("qualifies at 3 slides including page, and not at 2", () => {
    const two = buildYearInReview(inputFromSeed(2, 2026));
    const three = buildYearInReview(inputFromSeed(3, 2026));
    expect(repeatedActivitySlideCount(two)).toBe(2);
    expect(isEmptyYear(two)).toBe(true);
    expect(repeatedActivitySlideCount(three)).toBe(3);
    expect(isEmptyYear(three)).toBe(false);
    expect(three.page).toMatchObject({ book: "John", chapter: 3 });
    expect(three.page?.lines).toBeNull();
  });

  it("a never-tried Memory verse does not add a repeated-activity slide", () => {
    const input = inputFromSeed(2, 2026);
    input.memory = {
      verses: [
        {
          id: "keep",
          ref: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
          status: "new",
          learnStage: 0,
          intervalDays: 0,
          tries: [],
        },
      ],
      passages: [],
    };
    expect(repeatedActivitySlideCount(buildYearInReview(input))).toBe(2);
    expect(isEmptyYear(buildYearInReview(input))).toBe(true);
  });

  it("drops to 2 slides when the March note is deleted", () => {
    const input = inputFromSeed(3, 2026);
    input.notes = input.notes.filter(
      (note) => note.text !== YEAR_IN_REVIEW_DROP_NOTE_CONTENT,
    );
    expect(repeatedActivitySlideCount(buildYearInReview(input))).toBe(2);
    expect(isEmptyYear(buildYearInReview(input))).toBe(true);
  });

  it("stamps the listable year in March as last year", () => {
    expect(listableYearFromNow(Date.parse("2027-03-15T12:00:00.000Z"))).toBe(
      2026,
    );
    expect(listableYearFromNow(Date.parse("2026-12-29T12:00:00.000Z"))).toBe(
      2026,
    );
    const spec = buildYearInReviewPreviewSeed(
      3,
      listableYearFromNow(Date.parse("2027-03-15T12:00:00.000Z")),
    );
    expect(spec.notes.every((n) => n.localDate.startsWith("2026-"))).toBe(true);
  });
});
