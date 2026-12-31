import { getHighlightColor, HIGHLIGHT_COLORS } from "../highlight-colors";
import {
  splitTextByHighlights,
  type TextSegmentWithHighlight,
} from "../highlight-utils";
import { compareBibleOrder } from "./books";
import type { YearInReviewClock } from "./context";
import { chapterKey, parseChapterKey } from "./notes";
import { stampedParts } from "./stamp";
import {
  verseKey,
  type YearInReviewHighlight,
  type YearInReviewTexts,
} from "./types";

export const HIGHLIGHT_ORDER = HIGHLIGHT_COLORS.map((color) => color.id);

/** The color's paper fill; yellow for one the app no longer has. */
export function highlightHex(color: string): string {
  return getHighlightColor(color)?.paperHex ?? "#f5d96a";
}

export type MarkedPage = {
  book: string;
  chapter: number;
  count: number;
  verses: number;
  firstVerse: number;
  lastVerse: number;
};

/** The chapter with the most highlights, if it has at least `min`. */
export function findMarkedPage(
  highlights: readonly YearInReviewHighlight[],
  min = 3,
): MarkedPage | null {
  const per = new Map<string, YearInReviewHighlight[]>();
  for (const h of highlights) {
    const key = chapterKey(h.book, h.chapter);
    const list = per.get(key) ?? [];
    list.push(h);
    per.set(key, list);
  }
  let best: MarkedPage | null = null;
  for (const [key, list] of per) {
    const { book, chapter } = parseChapterKey(key);
    const verseNums = [...new Set(list.map((h) => h.verse))].sort(
      (a, b) => a - b,
    );
    const cand = {
      book,
      chapter,
      count: list.length,
      verses: verseNums.length,
      firstVerse: verseNums[0] ?? 1,
      lastVerse: verseNums[verseNums.length - 1] ?? 1,
    };
    if (
      !best ||
      cand.count > best.count ||
      (cand.count === best.count &&
        compareBibleOrder({ ...cand, verse: 0 }, { ...best, verse: 0 }) < 0)
    ) {
      best = cand;
    }
  }
  return best && best.count >= min ? best : null;
}

export type PageVerse = {
  verse: number;
  /** `day` is the day-of-year the highlight was made, by its stamp. */
  segments: (TextSegmentWithHighlight & { day?: number })[];
};

/** The chapter's verses split into highlighted and plain runs. */
export function pageSegments(
  page: MarkedPage,
  highlights: readonly YearInReviewHighlight[],
  texts: YearInReviewTexts,
  clock: YearInReviewClock,
): PageVerse[] | null {
  const out: PageVerse[] = [];
  const days = new Map(
    highlights.map((h) => [h.id, stampedParts(h, clock.timeZone).dayOfYear]),
  );
  for (let v = 1; v < 200; v++) {
    const text = texts.get(verseKey(page.book, page.chapter, v));
    if (text === undefined) {
      if (v === 1) return null;
      break;
    }
    const ranges = highlights
      .filter(
        (h) =>
          h.book === page.book && h.chapter === page.chapter && h.verse === v,
      )
      .map((h) => ({
        highlightId: h.id,
        startOffset: h.startOffset,
        endOffset: h.endOffset,
        color: h.color,
        createdAt: h.createdAt,
      }));
    out.push({
      verse: v,
      segments: splitTextByHighlights(text, ranges).map((s) => ({
        ...s,
        ...(s.highlightId ? { day: days.get(s.highlightId) } : {}),
      })),
    });
  }
  return out;
}

export type ColorTile = {
  id: string;
  color: string;
  /** Day-of-year it was made, by its stamp. */
  day: number;
  book: string;
  chapter: number;
  verse: number;
};

/** Highlights per month (0–11), oldest first within a month. */
export function colorMonths(
  highlights: readonly YearInReviewHighlight[],
  clock: YearInReviewClock,
): ColorTile[][] {
  const months: ColorTile[][] = Array.from({ length: 12 }, () => []);
  const sorted = [...highlights].sort((a, b) => a.createdAt - b.createdAt);
  for (const h of sorted) {
    const { month, dayOfYear } = stampedParts(h, clock.timeZone);
    months[month]?.push({
      id: h.id,
      color: h.color,
      day: dayOfYear,
      book: h.book,
      chapter: h.chapter,
      verse: h.verse,
    });
  }
  return months;
}
