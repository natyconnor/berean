import { useAction } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { EsvChapterData } from "../../../shared/esv-api";
import { toEsvQuery } from "../../../shared/esv-query";
import {
  readYearInReviewPassage,
  writeYearInReviewPassage,
} from "@/lib/esv-passage-cache";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildYearInReview,
  yearInReviewTextChapters,
  type YearInReviewModel,
} from "@/lib/year-in-review/model";
import { chapterKey } from "@/lib/year-in-review/notes";
import type { SampleProfile } from "@/lib/year-in-review/search";
import { verseKey, type YearInReviewInput } from "@/lib/year-in-review/types";
import type { ChapterLoad } from "./stage-api";

/** The sample fixture's model. Never touches Convex. */
export function useSampleYearInReview(
  profile: SampleProfile,
  year: number,
): YearInReviewModel {
  return useMemo(
    () => buildYearInReview(buildSampleInput(profile, year)),
    [profile, year],
  );
}

function addChapterText(
  into: Map<string, string>,
  book: string,
  chapter: number,
  data: EsvChapterData,
) {
  for (const v of data.verses)
    into.set(verseKey(book, chapter, v.number), v.text);
}

function chapterHasText(
  texts: ReadonlyMap<string, string>,
  book: string,
  chapter: number,
): boolean {
  for (const key of texts.keys()) {
    if (key.startsWith(`${book}|${chapter}|`)) return true;
  }
  return false;
}

/** The signed-in person's year from four read-only queries, before any text. */
function useLiveYearInput(year: number): YearInReviewInput | null {
  const [now] = useState(() => Date.now());
  const timeZone = getViewerTimeZone() ?? "UTC";
  const args = { year, timeZone };
  const notes = useQuery(api.yearInReview.notes, args);
  const links = useQuery(api.yearInReview.links, args);
  const marks = useQuery(api.yearInReview.highlights, args);
  const memory = useQuery(api.yearInReview.memory, args);
  return useMemo<YearInReviewInput | null>(() => {
    if (!notes || !links || !marks || !memory) return null;
    return {
      year,
      timeZone,
      now,
      notes,
      links,
      highlights: marks.highlights,
      hearts: marks.hearts,
      memory,
      texts: new Map(),
    };
  }, [notes, links, marks, memory, year, timeZone, now]);
}

/**
 * The signed-in person's year: four read-only queries, then ESV text for the
 * 1–3 chapters Verse of the year, Most-marked page, and Recite quote.
 */
export function useLiveYearInReview(year: number): {
  model: YearInReviewModel | null;
  copyright: string | null;
  chapterLoad: (book: string, chapter: number) => ChapterLoad;
  retryChapter: (book: string, chapter: number) => void;
} {
  const input = useLiveYearInput(year);
  const fetchPassage = useAction(api.esv.getPassage);
  const [texts, setTexts] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [copyright, setCopyright] = useState<string | null>(null);
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [retryAt, setRetryAt] = useState<Record<string, number>>({});

  const textless = useMemo(
    () => (input ? buildYearInReview(input) : null),
    [input],
  );
  const chapters = useMemo(
    () => (textless ? yearInReviewTextChapters(textless) : []),
    [textless],
  );
  const chaptersKey = chapters
    .map((c) => chapterKey(c.book, c.chapter))
    .join(",");
  const retryKey = Object.entries(retryAt)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, n]) => `${k}:${n}`)
    .join(",");
  const overlay = useMemo(
    () => overlayCachedChapters(texts, chapters),
    [texts, chapters],
  );

  const applyChapter = useCallback(
    (book: string, chapter: number, data: EsvChapterData) => {
      const k = chapterKey(book, chapter);
      addChapterTextToState(book, chapter, data, setTexts);
      setCopyright((c) => c ?? data.copyright);
      setFailed((prev) => withoutKey(prev, k));
      setRetrying((prev) => withoutKey(prev, k));
    },
    [],
  );

  useEffect(() => {
    if (chapters.length === 0) return;
    let cancelled = false;
    const missing = chapters.filter((ch) => {
      const k = chapterKey(ch.book, ch.chapter);
      if (chapterHasText(overlay.texts, ch.book, ch.chapter)) return false;
      return retrying.has(k) || !failed.has(k);
    });
    const load = async () => {
      await Promise.all(
        missing.map(async (ch) => {
          const k = chapterKey(ch.book, ch.chapter);
          try {
            const query = toEsvQuery(ch.book, ch.chapter);
            const data = await fetchPassage({ query });
            writeYearInReviewPassage(query, data);
            if (cancelled) return;
            applyChapter(ch.book, ch.chapter, data);
          } catch {
            if (cancelled) return;
            setFailed((prev) => withKey(prev, k));
            setRetrying((prev) => withoutKey(prev, k));
          }
        }),
      );
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    chapters,
    chaptersKey,
    retryKey,
    fetchPassage,
    applyChapter,
    overlay.texts,
    failed,
    retrying,
  ]);

  const chapterLoad = useCallback(
    (book: string, chapter: number): ChapterLoad => {
      const k = chapterKey(book, chapter);
      if (chapterHasText(overlay.texts, book, chapter)) return "ready";
      if (retrying.has(k)) return "retrying";
      if (failed.has(k)) return "failed";
      return "loading";
    },
    [overlay.texts, failed, retrying],
  );

  const retryChapter = useCallback((book: string, chapter: number) => {
    const k = chapterKey(book, chapter);
    setRetrying((prev) => {
      if (prev.has(k)) return prev;
      return withKey(prev, k);
    });
    setRetryAt((prev) => ({ ...prev, [k]: (prev[k] ?? 0) + 1 }));
  }, []);

  const model = useMemo(() => {
    if (!input || !textless) return null;
    return {
      ...buildYearInReview({ ...input, texts: overlay.texts }),
      graph: textless.graph,
    };
  }, [input, textless, overlay.texts]);
  return {
    model,
    copyright: copyright ?? overlay.copyright,
    chapterLoad,
    retryChapter,
  };
}

function overlayCachedChapters(
  texts: ReadonlyMap<string, string>,
  chapters: { book: string; chapter: number }[],
): { texts: ReadonlyMap<string, string>; copyright: string | null } {
  const map = new Map(texts);
  let copyright: string | null = null;
  let wrote = false;
  for (const ch of chapters) {
    if (chapterHasText(map, ch.book, ch.chapter)) continue;
    const data = readYearInReviewPassage(toEsvQuery(ch.book, ch.chapter));
    if (!data) continue;
    addChapterText(map, ch.book, ch.chapter, data);
    copyright = copyright ?? data.copyright;
    wrote = true;
  }
  return { texts: wrote ? map : texts, copyright };
}

function addChapterTextToState(
  book: string,
  chapter: number,
  data: EsvChapterData,
  setTexts: (
    update: (prev: ReadonlyMap<string, string>) => ReadonlyMap<string, string>,
  ) => void,
) {
  setTexts((prev) => {
    const next = new Map(prev);
    addChapterText(next, book, chapter, data);
    return next;
  });
}

function withKey(prev: ReadonlySet<string>, k: string): ReadonlySet<string> {
  if (prev.has(k)) return prev;
  const next = new Set(prev);
  next.add(k);
  return next;
}

function withoutKey(prev: ReadonlySet<string>, k: string): ReadonlySet<string> {
  if (!prev.has(k)) return prev;
  const next = new Set(prev);
  next.delete(k);
  return next;
}
