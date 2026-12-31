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

/** Parsed chapters with the text they came from. No bigger than the storage. */
const parsedPassages = new Map<
  string,
  { text: string; data: EsvChapterData | null }
>();

function parsePassage(text: string): EsvChapterData | null {
  try {
    const parsed = JSON.parse(text) as unknown;
    return isEsvChapterData(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The cached chapter, or null. Safe to call while rendering: it returns the
 * same object until the stored text changes. Callers share it, so don't
 * change it.
 */
export function getCachedPassage(query: string): EsvChapterData | null {
  const text = readStorageItem("session", passageCacheKey(query));
  if (!text) {
    parsedPassages.delete(query);
    return null;
  }
  const known = parsedPassages.get(query);
  if (known?.text === text) return known.data;
  const data = parsePassage(text);
  parsedPassages.set(query, { text, data });
  return data;
}

export function setCachedPassage(query: string, data: EsvChapterData): void {
  // A full sessionStorage just skips caching.
  writeStorageItem("session", passageCacheKey(query), JSON.stringify(data));
}

/** Survives tab close so Year in Review can skip the ESV API on a later visit. */
const PERSIST_PREFIX = "berean:year-in-review-esv-";

function persistKey(query: string): string {
  return `${PERSIST_PREFIX}${query}`;
}

/** A chapter saved across tabs, or null. */
export function getPersistedPassage(query: string): EsvChapterData | null {
  const text = readStorageItem("local", persistKey(query));
  return text ? parsePassage(text) : null;
}

export function setPersistedPassage(query: string, data: EsvChapterData): void {
  writeStorageItem("local", persistKey(query), JSON.stringify(data));
}

/**
 * Session cache, then the tab-surviving copy. A hit on the latter fills the
 * session so the reader in this tab does not refetch.
 */
export function readYearInReviewPassage(query: string): EsvChapterData | null {
  const session = getCachedPassage(query);
  if (session) return session;
  const persisted = getPersistedPassage(query);
  if (!persisted) return null;
  setCachedPassage(query, persisted);
  return getCachedPassage(query) ?? persisted;
}

export function writeYearInReviewPassage(
  query: string,
  data: EsvChapterData,
): void {
  setCachedPassage(query, data);
  setPersistedPassage(query, data);
}
