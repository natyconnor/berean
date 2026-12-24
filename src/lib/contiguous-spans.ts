import { enumerateScopeChapters } from "./scope-chapter-count";
import type { VerseScope } from "./verse-scope-match";

/** Scope chapters sit in one book with no skipped chapter numbers. */
export function scopeChaptersAreContiguous(scope: VerseScope): boolean {
  const chapters = enumerateScopeChapters(scope);
  if (chapters.length === 0) return false;
  const book = chapters[0]?.book;
  if (!book) return false;
  if (chapters.some((entry) => entry.book !== book)) return false;
  const sorted = chapters.map((entry) => entry.chapter).sort((a, b) => a - b);
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1];
    const current = sorted[i];
    if (previous === undefined || current === undefined) return false;
    if (current !== previous + 1) return false;
  }
  return true;
}
