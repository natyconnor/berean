import {
  hasMemoryVerseScope,
  validateMemoryVerseSearch,
  type MemoryVerseScope,
  type MemoryVerseSearch,
} from "@/lib/memory-verse-search";

export type MemoryReviewSearch = MemoryVerseSearch;
export type MemoryReviewVerseScope = MemoryVerseScope;

export function validateMemoryReviewSearch(
  search: Record<string, unknown>,
): MemoryReviewSearch {
  return validateMemoryVerseSearch(search);
}

export function hasReviewVerseScope(
  search: MemoryReviewSearch,
): search is MemoryReviewSearch & MemoryReviewVerseScope {
  return hasMemoryVerseScope(search);
}
