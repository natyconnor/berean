import { useAction } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { EsvChapterData } from "../../../shared/esv-api";
import { toEsvQuery } from "../../../shared/esv-query";
import { getCachedPassage, setCachedPassage } from "@/lib/esv-passage-cache";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildYearInReview,
  type YearInReviewModel,
} from "@/lib/year-in-review/model";
import type { SampleProfile } from "@/lib/year-in-review/search";
import { verseKey, type YearInReviewInput } from "@/lib/year-in-review/types";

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

type Chapter = { book: string; chapter: number };

/**
 * Chapters whose ESV text the cards need, most important first: the verse
 * of the year, the most-marked page, memorized verses and passages, then
 * every highlighted chapter (for the found poem and color tips).
 */
function neededChapters(
  input: YearInReviewInput,
  model: YearInReviewModel,
): Chapter[] {
  const out: Chapter[] = [];
  const seen = new Set<string>();
  const add = (book: string, chapter: number) => {
    const k = `${book}|${chapter}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ book, chapter });
  };
  if (model.verse) add(model.verse.book, model.verse.chapter);
  if (model.page) add(model.page.book, model.page.chapter);
  for (const v of input.memory.verses) {
    if (
      v.tries.length === 0 &&
      v.status !== "reviewing" &&
      v.status !== "mastered"
    )
      continue;
    add(v.ref.book, v.ref.chapter);
  }
  for (const p of input.memory.passages)
    for (const piece of p.pieces) add(piece.book, piece.chapter);
  // Highlighted chapters, most-marked first, up to a cap so a heavy
  // highlighter doesn't fire hundreds of ESV requests for one preview.
  const marks = new Map<string, { book: string; chapter: number; n: number }>();
  for (const h of input.highlights) {
    const k = `${h.book}|${h.chapter}`;
    const row = marks.get(k) ?? { book: h.book, chapter: h.chapter, n: 0 };
    row.n++;
    marks.set(k, row);
  }
  for (const m of [...marks.values()].sort((a, b) => b.n - a.n)) {
    if (out.length >= MAX_TEXT_CHAPTERS) break;
    add(m.book, m.chapter);
  }
  return out;
}

/** Most chapters of ESV text one preview loads. */
const MAX_TEXT_CHAPTERS = 80;

function addChapterText(
  into: Map<string, string>,
  book: string,
  chapter: number,
  data: EsvChapterData,
) {
  // Raw `text`, exactly as the reader slices highlight offsets.
  for (const v of data.verses)
    into.set(verseKey(book, chapter, v.number), v.text);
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
 * chapters the cards quote, through the shared session cache. The model is
 * rebuilt as text arrives, so cards that need text appear when it lands.
 */
export function useLiveYearInReview(year: number): {
  model: YearInReviewModel | null;
  pendingChapters: number;
  textError: boolean;
  copyright: string | null;
} {
  const input = useLiveYearInput(year);
  const fetchChaptersBatch = useAction(api.esv.getChaptersBatch);
  const [texts, setTexts] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [copyright, setCopyright] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [textError, setTextError] = useState(false);

  const textless = useMemo(
    () => (input ? buildYearInReview(input) : null),
    [input],
  );
  const chapters = useMemo(
    () => (input && textless ? neededChapters(input, textless) : []),
    [input, textless],
  );
  const chaptersKey = chapters.map((c) => `${c.book}|${c.chapter}`).join(",");

  useEffect(() => {
    if (chapters.length === 0) return;
    let cancelled = false;
    const load = async () => {
      const got = new Map<string, string>();
      const missing = new Map<string, number[]>();
      for (const { book, chapter } of chapters) {
        const cached = getCachedPassage(toEsvQuery(book, chapter));
        if (cached) {
          addChapterText(got, book, chapter, cached);
          setCopyright((c) => c ?? cached.copyright);
        } else missing.set(book, [...(missing.get(book) ?? []), chapter]);
      }
      let left = [...missing.values()].reduce((s, l) => s + l.length, 0);
      setTexts(new Map(got));
      setPending(left);
      // One batch per book, in priority order, publishing text as it lands.
      for (const [book, list] of missing) {
        if (cancelled) return;
        try {
          const results = await fetchChaptersBatch({ book, chapters: list });
          if (cancelled) return;
          for (const r of results) {
            setCachedPassage(toEsvQuery(book, r.chapter), r.data);
            addChapterText(got, book, r.chapter, r.data);
            setCopyright((c) => c ?? r.data.copyright);
          }
        } catch {
          if (!cancelled) setTextError(true);
        }
        left -= list.length;
        if (cancelled) return;
        setTexts(new Map(got));
        setPending(left);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
    // Keyed by value so a fresh array with the same chapters doesn't refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaptersKey, fetchChaptersBatch]);

  const model = useMemo(() => {
    if (!input || !textless) return null;
    // The links don't depend on verse text. The link ring starts over when it
    // gets a new graph, so every batch of text keeps the same one.
    return {
      ...buildYearInReview({ ...input, texts }),
      graph: textless.graph,
    };
  }, [input, textless, texts]);
  return { model, pendingChapters: pending, textError, copyright };
}
