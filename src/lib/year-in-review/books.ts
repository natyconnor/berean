import { BIBLE_BOOKS } from "../bible-books";
import { BIBLE_VERSE_COUNTS_BY_BOOK } from "../bible-verse-counts";

/**
 * Static per-book facts for the Year in review: canon order, verse count and
 * an approximate English word count (ESV, rounded; good enough for "longer
 * than the book of Ruth" comparisons).
 */

/** Approximate ESV word counts, in canon order. */
const APPROX_WORDS = [
  38262, 32685, 24541, 32896, 28352, 18854, 18966, 2574, 25048, 20600, 24513,
  23517, 20365, 26069, 7440, 10480, 5633, 18098, 42704, 15038, 5579, 2658,
  37036, 42654, 3411, 39401, 11602, 5174, 2033, 4216, 669, 1320, 3152, 1284,
  1475, 1616, 1130, 6443, 1781, 23684, 15166, 25939, 19094, 24245, 9422, 9462,
  6065, 3084, 3022, 2183, 1979, 1837, 1022, 2244, 1666, 896, 430, 6897, 2304,
  2476, 1553, 2517, 298, 294, 608, 11952,
];

/** Seven sections of the Bible, each a color on the cross-reference ring. */
export const BIBLE_SECTIONS = [
  { name: "Law", first: 0, last: 4, color: "#e8b660" },
  { name: "History", first: 5, last: 16, color: "#ee8a6a" },
  { name: "Poetry and wisdom", first: 17, last: 21, color: "#c49be2" },
  { name: "Prophets", first: 22, last: 38, color: "#6fb3ee" },
  { name: "Gospels and Acts", first: 39, last: 43, color: "#f4efe2" },
  { name: "Paul’s letters", first: 44, last: 56, color: "#8fd48a" },
  {
    name: "Other letters and Revelation",
    first: 57,
    last: 65,
    color: "#f08fb8",
  },
] as const;

export type BookStat = {
  index: number;
  name: string;
  chapters: number;
  verses: number;
  words: number;
  section: number;
  testament: "OT" | "NT";
};

export const BOOK_STATS: readonly BookStat[] = BIBLE_BOOKS.map(
  (book, index) => {
    const counts =
      (BIBLE_VERSE_COUNTS_BY_BOOK as Record<string, readonly number[]>)[
        book.name
      ] ?? [];
    return {
      index,
      name: book.name,
      chapters: book.chapters,
      verses: counts.reduce((sum, n) => sum + n, 0),
      words: APPROX_WORDS[index] ?? 0,
      section: BIBLE_SECTIONS.findIndex(
        (s) => index >= s.first && index <= s.last,
      ),
      testament: book.testament,
    };
  },
);

const INDEX_BY_NAME = new Map(BOOK_STATS.map((b) => [b.name, b.index]));

/** Canon index (0 = Genesis), or -1 for an unknown book name. */
export function bookIndex(name: string): number {
  return INDEX_BY_NAME.get(name) ?? -1;
}

export const NT_START = bookIndex("Matthew");

/** Compare two (book, chapter, verse) triples in Bible order. */
export function compareBibleOrder(
  a: { book: string; chapter: number; verse: number },
  b: { book: string; chapter: number; verse: number },
): number {
  return (
    bookIndex(a.book) - bookIndex(b.book) ||
    a.chapter - b.chapter ||
    a.verse - b.verse
  );
}
