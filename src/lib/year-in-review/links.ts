import { displayBookName } from "../bible-books";
import { BOOK_STATS, bookIndex } from "./books";
import type { YearInReviewLink, YearInReviewRef } from "./types";

/** "Romans 8:28" (or "Romans 8" for a chapter ref). */
export function refLabel(ref: YearInReviewRef): string {
  const book = displayBookName(ref.book);
  const single = (BOOK_STATS[bookIndex(ref.book)]?.chapters ?? 2) === 1;
  if (ref.scope === "chapter") return single ? book : `${book} ${ref.chapter}`;
  const head = single ? book : `${book} ${ref.chapter}:`;
  const verses =
    ref.startVerse === ref.endVerse
      ? `${ref.startVerse}`
      : `${ref.startVerse}–${ref.endVerse}`;
  return single ? `${head} ${verses}` : `${head}${verses}`;
}

/** "Romans 8:28" for one verse. */
export function verseLabel(v: {
  book: string;
  chapter: number;
  verse: number;
}): string {
  return refLabel({
    book: v.book,
    chapter: v.chapter,
    startVerse: v.verse,
    endVerse: v.verse,
  });
}

export type GraphLink = {
  /** Canon index of each end. */
  a: number;
  b: number;
  /** Position inside the book, 0..1 (by chapter). */
  fa: number;
  fb: number;
  ra: string;
  rb: string;
  createdAt: number;
};

export type LinkGraph = {
  links: GraphLink[];
  /** Links touching each book (a link inside one book counts twice). */
  bookCounts: number[];
  /** Up to five most-linked books. */
  topBooks: number[];
  /** The most-linked verse, with its count and ring position. */
  hub: { label: string; count: number; book: number; f: number } | null;
};

function position(ref: YearInReviewRef): number {
  const chapters = BOOK_STATS[bookIndex(ref.book)]?.chapters ?? 1;
  return Math.min(1, Math.max(0, (ref.chapter - 0.5) / chapters));
}

export function buildLinkGraph(raw: readonly YearInReviewLink[]): LinkGraph {
  const links: GraphLink[] = [];
  for (const l of raw) {
    const a = bookIndex(l.a.book);
    const b = bookIndex(l.b.book);
    if (a < 0 || b < 0) continue;
    links.push({
      a,
      b,
      fa: position(l.a),
      fb: position(l.b),
      ra: refLabel(l.a),
      rb: refLabel(l.b),
      createdAt: l.createdAt,
    });
  }
  links.sort((x, y) => x.createdAt - y.createdAt);
  const bookCounts = new Array<number>(BOOK_STATS.length).fill(0);
  const verseCounts = new Map<string, { n: number; book: number; f: number }>();
  const bump = (label: string, book: number, f: number) => {
    const cur = verseCounts.get(label) ?? { n: 0, book, f };
    cur.n += 1;
    verseCounts.set(label, cur);
  };
  for (const l of links) {
    bookCounts[l.a]++;
    bookCounts[l.b]++;
    bump(l.ra, l.a, l.fa);
    bump(l.rb, l.b, l.fb);
  }
  const topBooks = bookCounts
    .map((n, i) => [n, i] as const)
    .filter(([n]) => n > 0)
    .sort((x, y) => y[0] - x[0] || x[1] - y[1])
    .slice(0, 5)
    .map(([, i]) => i);
  let hub: LinkGraph["hub"] = null;
  for (const [label, v] of verseCounts) {
    if (!hub || v.n > hub.count)
      hub = { label, count: v.n, book: v.book, f: v.f };
  }
  return { links, bookCounts, topBooks, hub };
}

/** The books a book links to most, for the ring caption. */
export function topPartners(graph: LinkGraph, book: number, n = 3): number[] {
  const cnt = new Map<number, number>();
  for (const l of graph.links) {
    if (l.a === book && l.b !== book) cnt.set(l.b, (cnt.get(l.b) ?? 0) + 1);
    else if (l.b === book && l.a !== book)
      cnt.set(l.a, (cnt.get(l.a) ?? 0) + 1);
  }
  return [...cnt.entries()]
    .sort((x, y) => y[1] - x[1] || x[0] - y[0])
    .slice(0, n)
    .map(([i]) => i);
}
