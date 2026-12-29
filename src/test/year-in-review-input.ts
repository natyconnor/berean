import type {
  YearInReviewInput,
  YearInReviewVerseMemory,
} from "@/lib/year-in-review/types";

export const ROMANS_8_28 = {
  book: "Romans",
  chapter: 8,
  startVerse: 28,
  endVerse: 28,
};

/** What the Year in review is built from: 2026 with nothing in it. */
export function yearInReviewInput(
  extra: Partial<YearInReviewInput> = {},
): YearInReviewInput {
  return {
    year: 2026,
    timeZone: "UTC",
    now: Date.UTC(2026, 11, 10),
    notes: [],
    links: [],
    highlights: [],
    hearts: [],
    memory: { verses: [], passages: [] },
    texts: new Map(),
    ...extra,
  };
}

/** Romans 8:28 in review, a week apart. */
export function memorizedVerse(
  extra: Partial<YearInReviewVerseMemory> = {},
): YearInReviewVerseMemory {
  return {
    id: "v1",
    ref: ROMANS_8_28,
    status: "reviewing",
    learnStage: 3,
    intervalDays: 7,
    tries: [],
    ...extra,
  };
}
