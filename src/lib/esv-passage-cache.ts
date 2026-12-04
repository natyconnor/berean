import { isEsvChapterData, type EsvChapterData } from "../../shared/esv-api";
import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

/**
 * Per-tab cache of fetched ESV chapters (sessionStorage), so reopening a
 * chapter or a passage doesn't call the ESV action again. Browser only.
 */

/** Bumped when cached chapter shape, parsing, or cache keying changes. */
const CACHE_PREFIX = "esv_cache_v3_";

function passageCacheKey(query: string): string {
  return `${CACHE_PREFIX}${query}`;
}

export function getCachedPassage(query: string): EsvChapterData | null {
  const cached = readStorageItem("session", passageCacheKey(query));
  if (!cached) return null;
  try {
    const parsed = JSON.parse(cached) as unknown;
    return isEsvChapterData(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedPassage(query: string, data: EsvChapterData): void {
  // A full sessionStorage just skips caching.
  writeStorageItem("session", passageCacheKey(query), JSON.stringify(data));
}
