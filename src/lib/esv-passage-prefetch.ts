import type { EsvChapterData } from "../../shared/esv-api";
import { getCachedPassage, setCachedPassage } from "@/lib/esv-passage-cache";

type FetchPassage = (args: { query: string }) => Promise<EsvChapterData>;

/** Prefetches still running, by ESV query. */
const runningPrefetches = new Map<string, Promise<EsvChapterData>>();

/**
 * Fetch a chapter into the session cache before it's opened. Does nothing if
 * it is cached or on its way. A failure is dropped: opening the chapter
 * fetches it again and shows the error.
 */
export function prefetchPassage(query: string, fetchPassage: FetchPassage) {
  if (runningPrefetches.has(query) || getCachedPassage(query)) return;

  const request = fetchPassage({ query });
  runningPrefetches.set(query, request);
  request
    .then((data) => setCachedPassage(query, data))
    .catch(() => {})
    .finally(() => runningPrefetches.delete(query));
}

/** Wait for the chapter's prefetch if one is running, or fetch it. */
export function joinPrefetchOrFetch(
  query: string,
  fetchPassage: FetchPassage,
): Promise<EsvChapterData> {
  return runningPrefetches.get(query) ?? fetchPassage({ query });
}
