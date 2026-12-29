import { buildSampleInput } from "@/lib/year-in-review/fixture";
import type {
  YearInReviewHighlight,
  YearInReviewInput,
  YearInReviewLink,
  YearInReviewNote,
  YearInReviewRef,
} from "@/lib/year-in-review/types";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../convex/_generated/api";

/** Serves this input from the four yearInReview queries. */
export function mockYearQueries(input: YearInReviewInput) {
  const { notes, links, highlights, memory } = api.yearInReview;
  convexMock.query(notes).mockReturnValue(input.notes);
  convexMock.query(links).mockReturnValue(input.links);
  convexMock
    .query(highlights)
    .mockReturnValue({ highlights: input.highlights, hearts: input.hearts });
  convexMock.query(memory).mockReturnValue(input.memory);
}

/** The sample year with nothing but hearts. */
export function heartsOnlyInput(year: number): YearInReviewInput {
  return {
    ...buildSampleInput("full", year),
    notes: [],
    links: [],
    highlights: [],
    memory: { verses: [], passages: [] },
  };
}

/** A year with no activity: the sample happened the year after. */
export function emptyYearInput(year: number): YearInReviewInput {
  return { ...buildSampleInput("full", year + 1), year };
}

const UTC = "UTC";

function at(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 12);
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function ref(book: string, chapter: number, verse: number): YearInReviewRef {
  return { book, chapter, startVerse: verse, endVerse: verse };
}

function blankYear(year: number): YearInReviewInput {
  return {
    year,
    timeZone: UTC,
    now: Date.UTC(year, 11, 10),
    notes: [],
    links: [],
    highlights: [],
    hearts: [],
    memory: { verses: [], passages: [] },
    texts: new Map(),
  };
}

/** Three notes in Romans 8: home, and nothing else. */
export function homeNotes(year: number): YearInReviewNote[] {
  const romans8 = ref("Romans", 8, 28);
  return [1, 2, 3].map((day) => {
    const createdAt = at(year, 6, day);
    return {
      id: `home-${day}`,
      createdAt,
      updatedAt: createdAt,
      text: "one two three",
      refs: [romans8],
      localDate: dateKey(year, 6, day),
      timeZone: UTC,
    };
  });
}

/** Three highlights in John 3: page. */
export function pageHighlights(year: number): YearInReviewHighlight[] {
  return [16, 17, 18].map((verse) => {
    const createdAt = at(year, 6, 15);
    return {
      id: `page-${verse}`,
      book: "John",
      chapter: 3,
      verse,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      createdAt,
      localDate: dateKey(year, 6, 15),
      timeZone: UTC,
    };
  });
}

/** Five verse-to-verse links: web. */
export function webLinks(year: number): YearInReviewLink[] {
  const verses = [
    ref("John", 1, 1),
    ref("John", 3, 16),
    ref("Romans", 8, 28),
    ref("Psalms", 23, 1),
    ref("Genesis", 1, 1),
    ref("Matthew", 5, 3),
  ];
  const createdAt = at(year, 6, 15);
  return verses.slice(0, 5).map((a, i) => ({
    id: `web-${i}`,
    a,
    b: verses[i + 1],
    createdAt,
    source: "link" as const,
    localDate: dateKey(year, 6, 15),
    timeZone: UTC,
  }));
}

/** Home + page: two qualifying slides, including `page`. */
export function twoSlideInput(year: number): YearInReviewInput {
  return {
    ...blankYear(year),
    notes: homeNotes(year),
    highlights: pageHighlights(year),
  };
}

/** Home + page + web: three qualifying slides, including `page`. */
export function threeSlideInput(year: number): YearInReviewInput {
  return {
    ...twoSlideInput(year),
    links: webLinks(year),
  };
}
