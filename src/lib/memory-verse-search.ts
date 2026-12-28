import { validateMemoryReturnSearch } from "@/lib/memory-return";

export interface MemoryVerseSearch {
  book?: string;
  chapter?: number;
  startVerse?: number;
  endVerse?: number;
  /** Open straight into the verse's refresher (••• Refresh). */
  refresh?: true;
  /** Where Done and the session's back link go. */
  return?: string;
}

export interface MemoryVerseScope {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export interface MemoryVerseReference {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

function parsePositiveInt(value: unknown): number | undefined {
  const numeric =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : Number.NaN;
  if (!Number.isFinite(numeric)) return undefined;
  const rounded = Math.floor(numeric);
  return rounded > 0 ? rounded : undefined;
}

export function validateMemoryVerseSearch(
  search: Record<string, unknown>,
): MemoryVerseSearch {
  const returnSearch = validateMemoryReturnSearch(search);
  const book = typeof search.book === "string" ? search.book.trim() : "";
  const chapter = parsePositiveInt(search.chapter);
  const startVerse = parsePositiveInt(search.startVerse);
  const endVerseCandidate = parsePositiveInt(search.endVerse);

  if (!book || chapter === undefined || startVerse === undefined) {
    return returnSearch;
  }

  const endVerse =
    endVerseCandidate === undefined
      ? startVerse
      : Math.max(startVerse, endVerseCandidate);

  return {
    book,
    chapter,
    startVerse,
    endVerse,
    ...parseRefreshSearch(search),
    ...returnSearch,
  };
}

/**
 * Open straight into the refresher (••• or summary Refresh).
 * Links write `refresh=1`; the router then serializes the flag as `true`.
 */
export function parseRefreshSearch(search: Record<string, unknown>): {
  refresh?: true;
} {
  const refresh =
    search.refresh === true ||
    search.refresh === 1 ||
    search.refresh === "1" ||
    search.refresh === "true";
  return refresh ? { refresh: true } : {};
}

export function hasMemoryVerseScope(
  search: MemoryVerseSearch,
): search is MemoryVerseSearch & MemoryVerseScope {
  return (
    typeof search.book === "string" &&
    search.book.length > 0 &&
    typeof search.chapter === "number" &&
    typeof search.startVerse === "number" &&
    typeof search.endVerse === "number"
  );
}

export function memoryVerseSearch(
  reference: MemoryVerseReference,
): MemoryVerseScope {
  return {
    book: reference.book,
    chapter: reference.chapter,
    startVerse: reference.startVerse,
    endVerse: reference.endVerse,
  };
}
