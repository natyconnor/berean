/**
 * Raw, read-only inputs to the Year in review builders. The Convex queries in
 * `convex/yearInReview.ts` return these shapes (already filtered to the year
 * and to activity after any Start over); the sample fixture produces them too,
 * so both go through the same builders.
 */

export type YearInReviewRef = {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  scope?: "chapter";
};

export type YearInReviewNote = {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Plain text (`notes.content`). Quoted verse lines start with "> ". */
  text: string;
  /** Anchor verse refs (`noteVerseLinks`). */
  refs: YearInReviewRef[];
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewLink = {
  id: string;
  a: YearInReviewRef;
  b: YearInReviewRef;
  createdAt: number;
  /** `verseLinks` row, or an `@` link inside a note. */
  source: "link" | "inline";
  /** Read-time placement: legacy zone, not a stored stamp. */
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewHighlight = {
  id: string;
  book: string;
  chapter: number;
  verse: number;
  startOffset: number;
  endOffset: number;
  color: string;
  createdAt: number;
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewHeart = {
  ref: YearInReviewRef;
  createdAt: number;
  /** Read-time placement: legacy zone, not a stored stamp. */
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewTryMode = "learn" | "review" | "practice" | "deck";

/** One counted try (refresher First letters holds are left out). */
export type YearInReviewTry = {
  t: number;
  mode: YearInReviewTryMode;
  accuracy: number;
  stage: number;
  durationMs?: number;
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewMemoryStatus =
  "new" | "learning" | "reviewing" | "mastered";

export type YearInReviewVerseMemory = {
  id: string;
  ref: YearInReviewRef;
  status: YearInReviewMemoryStatus;
  learnStage: number;
  intervalDays: number;
  lapses: number;
  createdAt: number;
  startedOverAt?: number;
  /** First counted Review try before the year (after Start over), if any. */
  firstReviewBeforeYearAt?: number;
  firstReviewBeforeYearLocalDate?: string;
  firstReviewBeforeYearTimeZone?: string;
  /** Latest counted try before the year (after Start over), if any. */
  lastTryBeforeYearAt?: number;
  lastTryBeforeYearLocalDate?: string;
  lastTryBeforeYearTimeZone?: string;
  /** First counted Review try after the year, when a past year is opened. */
  firstReviewAfterYearAt?: number;
  /** Its next counted try after the year was still a Learn try. */
  learningAfterYear?: boolean;
  /** Counted tries in the year after Start over, oldest first. */
  tries: YearInReviewTry[];
};

export type YearInReviewPassageTry = {
  t: number;
  kind: "rope" | "repair" | "review" | "frontier";
  accuracy: number;
  durationMs?: number;
  localDate?: string;
  timeZone?: string;
};

export type YearInReviewPassage = {
  id: string;
  name: string;
  status: "building" | "reviewing" | "mastered";
  pieces: {
    book: string;
    chapter: number;
    startVerse: number;
    endVerse: number;
  }[];
  intervalDays: number;
  createdAt: number;
  /** When it was memorized (the try that completed it), if known. */
  memorizedAt?: number;
  memorizedLocalDate?: string;
  memorizedTimeZone?: string;
  /** Tries in the year after Start over, oldest first. */
  tries: YearInReviewPassageTry[];
};

export type YearInReviewMemory = {
  verses: YearInReviewVerseMemory[];
  passages: YearInReviewPassage[];
};

/** Verse text by `book|chapter|verse`, filled from the ESV on the client. */
export type YearInReviewTexts = ReadonlyMap<string, string>;

export function verseKey(book: string, chapter: number, verse: number): string {
  return `${book}|${chapter}|${verse}`;
}

export type YearInReviewInput = {
  year: number;
  timeZone: string;
  /** Client clock; data after it doesn't exist yet. */
  now: number;
  notes: YearInReviewNote[];
  links: YearInReviewLink[];
  highlights: YearInReviewHighlight[];
  hearts: YearInReviewHeart[];
  memory: YearInReviewMemory;
  texts: YearInReviewTexts;
};
