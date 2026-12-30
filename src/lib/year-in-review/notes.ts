import { BOOK_STATS, NT_START, bookIndex } from "./books";
import type { YearInReviewClock } from "./context";
import { stampedParts } from "./stamp";
import type { YearInReviewNote } from "./types";
import { monthOfDay } from "./year-range";

/** The note's own writing: quoted verse lines ("> …") are left out. */
export function ownNoteText(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(">"))
    .join("\n");
}

export function countWords(text: string): number {
  const m = text.match(/[A-Za-z0-9À-ɏ'’-]+/g);
  return m ? m.filter((w) => /[A-Za-z0-9À-ɏ]/.test(w)).length : 0;
}

export function noteWordCount(note: YearInReviewNote): number {
  return countWords(ownNoteText(note.text));
}

export function chapterKey(book: string, chapter: number): string {
  return `${book}|${chapter}`;
}

export function parseChapterKey(key: string): {
  book: string;
  chapter: number;
} {
  const [book = "", chapter = "0"] = key.split("|");
  return { book, chapter: Number(chapter) };
}

/** Distinct books a note is anchored in. */
function noteBooks(note: YearInReviewNote): Set<string> {
  return new Set(note.refs.map((r) => r.book).filter((b) => bookIndex(b) >= 0));
}

/** Distinct chapters a note is anchored in. */
export function noteChapters(note: YearInReviewNote): Set<string> {
  return new Set(
    note.refs
      .filter((r) => bookIndex(r.book) >= 0)
      .map((r) => chapterKey(r.book, r.chapter)),
  );
}

/** Notes per book (a note counts once per book it's anchored in). */
export function notesPerBook(
  notes: readonly YearInReviewNote[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const note of notes) {
    for (const book of noteBooks(note)) out.set(book, (out.get(book) ?? 0) + 1);
  }
  return out;
}

export type ShelfModel = {
  unit: "notes" | "verses";
  counts: Map<string, number>;
  max: number;
  /** Up to three books with the highest counts, highest first. */
  top: string[];
  booksUsed: number;
  /** Per testament: items (each counted once) and books used. */
  testaments: { ot: TestamentTotal; nt: TestamentTotal };
};

export type TestamentTotal = { count: number; books: number };

export function buildShelf(
  counts: Map<string, number>,
  unit: "notes" | "verses",
  /** Items per testament, each counted once; defaults to summing books. */
  itemTotals?: { ot: number; nt: number },
): ShelfModel {
  const entries = [...counts.entries()].filter(([, n]) => n > 0);
  entries.sort((a, b) => b[1] - a[1] || bookIndex(a[0]) - bookIndex(b[0]));
  const ot = { count: 0, books: 0 };
  const nt = { count: 0, books: 0 };
  for (const [book, n] of entries) {
    const side = bookIndex(book) >= NT_START ? nt : ot;
    side.count += n;
    side.books += 1;
  }
  if (itemTotals) {
    ot.count = itemTotals.ot;
    nt.count = itemTotals.nt;
  }
  return {
    unit,
    counts: new Map(entries),
    max: entries[0]?.[1] ?? 0,
    top: entries.slice(0, 3).map(([book]) => book),
    booksUsed: entries.length,
    testaments: { ot, nt },
  };
}

/** Notes with any anchor in each testament (a note can count in both). */
export function notesPerTestament(notes: readonly YearInReviewNote[]): {
  ot: number;
  nt: number;
} {
  let ot = 0;
  let nt = 0;
  for (const note of notes) {
    const idx = [...noteBooks(note)].map(bookIndex);
    if (idx.some((i) => i < NT_START)) ot++;
    if (idx.some((i) => i >= NT_START)) nt++;
  }
  return { ot, nt };
}

/**
 * Spine height as a share of the shelf: books with nothing are short uniform
 * stubs; the rest rise with the square root of count ÷ max to the full height.
 */
export function spineHeightShare(count: number, max: number): number {
  const STUB = 0.16;
  if (count <= 0 || max <= 0) return STUB;
  return 0.3 + 0.7 * Math.sqrt(count / max);
}

export type HomeChapter = {
  book: string;
  chapter: number;
  noteCount: number;
  /** Distinct months (0–11) the chapter's notes were written in. */
  months: number[];
  /** Distinct days the chapter's notes were written on. */
  days: number;
  /** Chapters with the most notes, most first (the home chapter leads). */
  topChapters: { book: string; chapter: number; count: number }[];
  /** Books with the most notes, most first. */
  topBooks: { book: string; count: number }[];
};

/**
 * Whether the home chapter's notes are spread out enough for a timeline.
 * Notes written in one sitting make a single dot, so the card shows the
 * chapter and book rankings instead.
 */
export function homeIsSpread(home: Pick<HomeChapter, "days" | "months">) {
  return home.days >= 3 && home.months.length >= 2;
}

/** The chapter with the most notes, if it has at least `min` of them. */
export function findHomeChapter(
  notes: readonly YearInReviewNote[],
  clock: YearInReviewClock,
  min = 3,
  rankSize = 5,
): HomeChapter | null {
  const byChapter = new Map<string, YearInReviewNote[]>();
  for (const note of notes) {
    for (const key of noteChapters(note)) {
      const list = byChapter.get(key) ?? [];
      list.push(note);
      byChapter.set(key, list);
    }
  }
  const ranked = [...byChapter.entries()].sort(
    (a, b) => b[1].length - a[1].length || compareChapterKeys(a[0], b[0]),
  );
  const best = ranked[0];
  if (!best || best[1].length < min) return null;
  const { book, chapter } = parseChapterKey(best[0]);
  const months = [
    ...new Set(best[1].map((n) => stampedParts(n, clock.timeZone).month)),
  ].sort((a, b) => a - b);
  const days = new Set(
    best[1].map((n) => stampedParts(n, clock.timeZone).dayOfYear),
  ).size;
  const topChapters = ranked
    .slice(0, rankSize)
    .map(([key, list]) => ({ ...parseChapterKey(key), count: list.length }));
  const topBooks = [...notesPerBook(notes).entries()]
    .sort((a, b) => b[1] - a[1] || bookIndex(a[0]) - bookIndex(b[0]))
    .slice(0, rankSize)
    .map(([b, count]) => ({ book: b, count }));
  return {
    book,
    chapter,
    noteCount: best[1].length,
    months,
    days,
    topChapters,
    topBooks,
  };
}

function compareChapterKeys(a: string, b: string): number {
  const x = parseChapterKey(a);
  const y = parseChapterKey(b);
  return bookIndex(x.book) - bookIndex(y.book) || x.chapter - y.chapter;
}

export type WordsColumn = { name: string; words: number; you?: boolean };

/**
 * Columns for the Words written waffle: Romans for scale, the book just
 * shorter than the total, "Your notes", then the next two longer books.
 */
export function wordsColumns(total: number): {
  columns: WordsColumn[];
  below: WordsColumn | null;
  next: WordsColumn | null;
} {
  const sorted = [...BOOK_STATS].sort((a, b) => a.words - b.words);
  const belowBook = [...sorted].reverse().find((b) => b.words < total) ?? null;
  const above = sorted.filter((b) => b.words > total).slice(0, 2);
  const romans = BOOK_STATS[bookIndex("Romans")];
  const below = belowBook
    ? { name: belowBook.name, words: belowBook.words }
    : null;
  const columns: WordsColumn[] = [];
  const add = (c: WordsColumn | null) => {
    if (c && !columns.some((x) => x.name === c.name)) columns.push(c);
  };
  if (romans) add({ name: romans.name, words: romans.words });
  add(below);
  columns.push({ name: "Your notes", words: total, you: true });
  for (const b of above) add({ name: b.name, words: b.words });
  // Keep Romans first, then everything else by length.
  const [first, ...rest] = columns;
  const ordered = first
    ? [first, ...rest.sort((a, b) => a.words - b.words)]
    : [];
  return {
    columns: ordered,
    below,
    next: above[0] ? { name: above[0].name, words: above[0].words } : null,
  };
}

/**
 * Squares per row for a waffle so the tallest column fills the height: try
 * each count from `minPerRow` to `maxPerRow` and keep the one with the biggest
 * cell.
 */
export function waffleLayout(
  maxCells: number,
  columnWidth: number,
  height: number,
  gap = 2,
  minPerRow = 4,
  maxPerRow = 14,
): { perRow: number; cell: number } {
  let perRow = Math.min(10, maxPerRow);
  let cell = 0;
  for (let k = minPerRow; k <= maxPerRow; k++) {
    const rows = Math.ceil(maxCells / k);
    const z = Math.min((columnWidth - (k - 1) * gap) / k, height / rows - gap);
    if (z > cell) {
      cell = z;
      perRow = k;
    }
  }
  return { perRow, cell: Math.max(1, cell) };
}

export type CompassMonth = {
  month: number;
  notes: number;
  chapters: number;
  /** 0 = wide, 1 = deep: share of the month's notes in its 3 busiest chapters. */
  depth: number;
  memoryDays: number;
  /** Days with a note, highlight or link. */
  writingDays: number;
  /**
   * 0 = all writing, 1 = all Memory: Memory days over Memory days plus
   * writing days. (Not over all active days: a daily memorizer would sit
   * near 1 every month.)
   */
  memoryShare: number;
};

/**
 * One point per month with notes. `memoryDayList` and `writingDayList` are
 * day-of-year indexes (repeats are fine).
 */
export function buildCompass(
  notes: readonly YearInReviewNote[],
  clock: YearInReviewClock,
  memoryDayList: readonly number[],
  writingDayList: readonly number[],
): CompassMonth[] {
  const byMonth: YearInReviewNote[][] = Array.from({ length: 12 }, () => []);
  for (const n of notes)
    byMonth[stampedParts(n, clock.timeZone).month]?.push(n);
  const memDays = new Array<number>(12).fill(0);
  const writeDays = new Array<number>(12).fill(0);
  for (const d of new Set(memoryDayList)) memDays[monthOfDay(clock.year, d)]++;
  for (const d of new Set(writingDayList))
    writeDays[monthOfDay(clock.year, d)]++;
  const out: CompassMonth[] = [];
  byMonth.forEach((list, month) => {
    if (list.length === 0) return;
    const per = new Map<string, number>();
    for (const n of list) {
      const first = [...noteChapters(n)][0];
      if (first) per.set(first, (per.get(first) ?? 0) + 1);
    }
    const counts = [...per.values()].sort((a, b) => b - a);
    const top3 = counts.slice(0, 3).reduce((s, x) => s + x, 0);
    const anchored = counts.reduce((s, x) => s + x, 0);
    // A month with three or fewer chapters is deep only if it had enough notes
    // to tell; scale by how many notes there were.
    const raw = anchored ? top3 / anchored : 0;
    const spread = per.size <= 3 ? Math.min(1, anchored / 6) : 1;
    const depth = per.size <= 3 ? 0.5 + (raw - 0.5) * spread : raw;
    const mem = memDays[month] ?? 0;
    const write = writeDays[month] ?? 0;
    out.push({
      month,
      notes: list.length,
      chapters: per.size,
      depth: clamp01(depth),
      memoryDays: mem,
      writingDays: write,
      memoryShare: mem + write > 0 ? mem / (mem + write) : 0,
    });
  });
  return out;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
