/**
 * Raw, read-only inputs to the Year in review builders. The Convex queries in
 * `convex/yearInReview.ts` return these shapes (already filtered to the year
 * and to activity after any Start over); the sample fixture produces them too,
 * so both go through the same builders.
 */

export type YirRef = {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  scope?: "chapter";
};

export type YirNote = {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Plain text (`notes.content`). Quoted verse lines start with "> ". */
  text: string;
  /** Anchor verse refs (`noteVerseLinks`). */
  refs: YirRef[];
  localDate?: string;
  timeZone?: string;
};

export type YirLink = {
  id: string;
  a: YirRef;
  b: YirRef;
  createdAt: number;
  /** `verseLinks` row, or an `@` link inside a note. */
  source: "link" | "inline";
  /** Read-time placement: legacy zone, not a stored stamp. */
  localDate?: string;
  timeZone?: string;
};

export type YirHighlight = {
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

export type YirHeart = {
  ref: YirRef;
  createdAt: number;
  /** Read-time placement: legacy zone, not a stored stamp. */
  localDate?: string;
  timeZone?: string;
};

export type YirTryMode = "learn" | "review" | "practice" | "deck";

/** One counted try (refresher First letters holds are left out). */
export type YirTry = {
  t: number;
  mode: YirTryMode;
  accuracy: number;
  stage: number;
  durationMs?: number;
  localDate?: string;
  timeZone?: string;
};

export type YirMemoryStatus = "new" | "learning" | "reviewing" | "mastered";

export type YirVerseMemory = {
  id: string;
  ref: YirRef;
  status: YirMemoryStatus;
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
  /** Counted tries in the year after Start over, oldest first. */
  tries: YirTry[];
};

export type YirPassageTry = {
  t: number;
  kind: "rope" | "repair" | "review" | "frontier";
  accuracy: number;
  durationMs?: number;
  localDate?: string;
  timeZone?: string;
};

export type YirPassage = {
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
  tries: YirPassageTry[];
};

export type YirMemory = {
  verses: YirVerseMemory[];
  passages: YirPassage[];
};

/** Verse text by `book|chapter|verse`, filled from the ESV on the client. */
export type YirTexts = ReadonlyMap<string, string>;

export function verseKey(book: string, chapter: number, verse: number): string {
  return `${book}|${chapter}|${verse}`;
}

export type YirInput = {
  year: number;
  timeZone: string;
  /** Client clock; data after it doesn't exist yet. */
  now: number;
  notes: YirNote[];
  links: YirLink[];
  highlights: YirHighlight[];
  hearts: YirHeart[];
  memory: YirMemory;
  texts: YirTexts;
};
