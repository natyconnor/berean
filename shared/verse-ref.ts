/**
 * Canonical verse-reference shapes, shared by Convex and the client. This file
 * has no imports so anything (shared/, convex/, src/) can depend on it.
 */

/** An exact span of verses within one chapter. */
export interface VerseSpan {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export type VerseRefScope = "chapter";

/** A {@link VerseSpan} that may instead target a whole chapter. */
export interface VerseRef extends VerseSpan {
  /** Present when the link targets an entire chapter (anchor verses are 1–1). */
  scope?: VerseRefScope;
}
