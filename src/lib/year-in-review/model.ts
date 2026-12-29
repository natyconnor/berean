import {
  CARD_DEFS,
  MAX_MEMORY_CARDS,
  MEMORY_ACT,
  MIN_REPEATED_ACTIVITY_CARDS,
  REPEATED_ACTIVITY_CARD_IDS,
  type CardDef,
  type CardId,
} from "./cards";
import { makeClock, type YearInReviewClock } from "./context";
import {
  buildPhrases,
  colorMonths,
  findMarkedPage,
  pageSegments,
  type ColorTile,
  type MarkedPage,
  type PageVerse,
  type Phrase,
} from "./highlights";
import { formatVerseRefTitle } from "../verse-ref-utils";
import { buildLinkGraph, verseLabel, type LinkGraph } from "./links";
import {
  buildLadder,
  buildMemoryModel,
  buildTimeToLearn,
  climbSeries,
  findHardestWon,
  refText,
  type ClimbPoint,
  type HardestWon,
  type Ladder,
  type MemoryModel,
  type TimeToLearn,
} from "./memory-stats";
import {
  buildCompass,
  buildShelf,
  findHomeChapter,
  noteChapters,
  notesPerBook,
  notesPerTestament,
  noteWordCount,
  ownNoteText,
  chapterKey,
  wordsColumns,
  type CompassMonth,
  type HomeChapter,
  type ShelfModel,
  type WordsColumn,
} from "./notes";
import { pickNotesOfYear, type NoteOfYear } from "./note-of-year";
import type {
  YearInReviewInput,
  YearInReviewNote,
  YearInReviewRef,
} from "./types";
import { findVerseOfYear, type VerseOfYear } from "./verse-of-year";
import {
  excerptAround,
  findWordOfYear,
  type WordItem,
  type WordOfYear,
} from "./words";
import {
  stampInYear,
  stampZone,
  stampedParts,
  type StampedInstant,
} from "./stamp";
import { dayLabel, localParts, monthOfDay } from "./year-range";

export type HomeLane = {
  name: string;
  events: { day: number; label: string }[];
};

type CardStatus = CardDef & { shown: boolean };

export type YearInReviewModel = {
  clock: YearInReviewClock;
  totals: {
    notes: number;
    noteWords: number;
    highlights: number;
    links: number;
    memorized: number;
    passages: number;
    hearts: number;
    booksTouched: number;
  };
  shelf: ShelfModel;
  home: (HomeChapter & { lanes: HomeLane[] }) | null;
  words: {
    total: number;
    columns: WordsColumn[];
    below: WordsColumn | null;
    next: WordsColumn | null;
  };
  graph: LinkGraph;
  phrases: Phrase[];
  /** `lines` is the chapter's text, null while it loads. */
  page: (MarkedPage & { lines: PageVerse[] | null }) | null;
  colors: ColorTile[][];
  memory: MemoryModel;
  timeToLearn: TimeToLearn;
  climb: ClimbPoint[];
  hardest: HardestWon | null;
  ladder: Ladder;
  word:
    | (WordOfYear & {
        examples: Record<
          "notes" | "highlights" | "verses",
          { text: string; meta: string }[]
        >;
      })
    | null;
  /** Note of the year candidates, best first. */
  noteOfYear: (NoteOfYear & { meta: string })[];
  compass: CompassMonth[];
  /** Days in the year with a note, highlight or link. */
  writingDays: number;
  usesMemory: boolean;
  verse: (VerseOfYear & { text: string | null }) | null;
  /** `fallback`: their best-known verse, standing in for the verse of the year. */
  recite: {
    label: string;
    text: string;
    byHeart: boolean;
    fallback: boolean;
  } | null;
  cards: CardStatus[];
};

const fmt = (n: number) => n.toLocaleString("en-US");

export function buildYearInReview(input: YearInReviewInput): YearInReviewModel {
  const clock = makeClock(input.year, input.timeZone, input.now);
  const notes = input.notes.filter((n) =>
    stampInYear(n, input.year, input.timeZone),
  );
  const links = input.links.filter((l) =>
    stampInYear(l, input.year, input.timeZone),
  );
  const highlights = input.highlights.filter((h) =>
    stampInYear(h, input.year, input.timeZone),
  );
  const hearts = input.hearts.filter((h) =>
    stampInYear(h, input.year, input.timeZone),
  );
  const texts = input.texts;

  const memory = buildMemoryModel(input.memory, texts, clock);
  const usesMemory = memory.tries.length > 0;

  const noteWords = notes.reduce((s, n) => s + noteWordCount(n), 0);
  const perBook = notesPerBook(notes);
  const memoBooks = new Map<string, number>();
  for (const m of memory.memorized)
    memoBooks.set(m.book, (memoBooks.get(m.book) ?? 0) + 1);
  const shelf =
    notes.length > 0
      ? buildShelf(perBook, "notes", notesPerTestament(notes))
      : buildShelf(memoBooks, "verses");

  const homeBase = findHomeChapter(notes, clock);
  const home = homeBase
    ? {
        ...homeBase,
        lanes: homeLanes(homeBase, { notes, links, highlights, memory }, clock),
      }
    : null;

  const graph = buildLinkGraph(links);
  const phrases = buildPhrases(highlights, texts, clock);
  const pageBase = findMarkedPage(highlights);
  const page = pageBase
    ? { ...pageBase, lines: pageSegments(pageBase, highlights, texts, clock) }
    : null;
  const colors = colorMonths(highlights, clock);

  const timeToLearn = buildTimeToLearn(memory);
  const climb = climbSeries(memory, clock);
  const hardest = findHardestWon(memory, clock);
  const ladder = buildLadder(memory);

  const verseBase = findVerseOfYear(
    { notes, highlights, hearts, links, memory },
    clock,
  );
  const verse = verseBase
    ? {
        ...verseBase,
        text: refText(
          {
            book: verseBase.book,
            chapter: verseBase.chapter,
            startVerse: verseBase.verse,
            endVerse: verseBase.verse,
          },
          texts,
        ),
      }
    : null;

  // Word of the year.
  const items: WordItem[] = [
    ...notes.map((n) => ({ id: n.id, source: "notes" as const, text: n.text })),
    ...phrases.map((p) => ({
      id: p.id,
      source: "highlights" as const,
      text: p.text,
    })),
    ...memory.memorized
      .filter((m) => m.text)
      .map((m) => ({
        id: m.id,
        source: "verses" as const,
        text: m.text ?? "",
      })),
  ];
  const wordBase = findWordOfYear(items);
  const word = wordBase
    ? {
        ...wordBase,
        examples: wordExamples(wordBase, notes, phrases, memory, clock),
      }
    : null;

  const homeKey = home ? chapterKey(home.book, home.chapter) : null;
  const noteOfYear = pickNotesOfYear(
    notes.map((n) => {
      const chapters = [...noteChapters(n)];
      return {
        id: n.id,
        text: n.text,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
        chapters,
        onVerse:
          !!verse &&
          n.refs.some(
            (r) =>
              r.book === verse.book &&
              r.chapter === verse.chapter &&
              r.scope !== "chapter" &&
              r.startVerse <= verse.verse &&
              r.endVerse >= verse.verse,
          ),
        onHome: homeKey !== null && chapters.includes(homeKey),
        revisited: revisitedLabel(n, clock) !== null,
      };
    }),
    word?.word ?? null,
  ).flatMap((l) => {
    const note = notes.find((n) => n.id === l.noteId);
    return note ? [{ ...l, meta: noteMeta(note, clock) }] : [];
  });

  const writingDays = [...notes, ...highlights, ...links].map(
    (item) => stampedParts(item, input.timeZone).dayOfYear,
  );
  const memoryDays = memory.dayCounts.flatMap((n, d) => (n > 0 ? [d] : []));
  const compass = buildCompass(notes, clock, memoryDays, writingDays);

  const recite = buildRecite(verse, memory);

  const totals = {
    notes: notes.length,
    noteWords,
    highlights: highlights.length,
    links: graph.links.length,
    memorized: memory.memorized.length,
    passages: memory.passages.length,
    hearts: hearts.length,
    booksTouched: new Set([
      ...perBook.keys(),
      ...memoBooks.keys(),
      ...highlights.map((h) => h.book),
    ]).size,
  };

  const year = {
    clock,
    totals,
    shelf,
    home,
    words: { total: noteWords, ...wordsColumns(noteWords) },
    graph,
    phrases,
    page,
    colors,
    memory,
    timeToLearn,
    climb,
    hardest,
    ladder,
    word,
    noteOfYear,
    compass,
    writingDays: new Set(writingDays).size,
    usesMemory,
    verse,
    recite,
  };
  return { ...year, cards: cardStatuses(year) };
}

/** "Mar 9": the day an item was stamped with. */
function stampLabel(item: StampedInstant, clock: YearInReviewClock): string {
  const p = stampedParts(item, clock.timeZone);
  return dayLabel(p.year, p.dayOfYear);
}

/**
 * "Mar 9" for the last edit, if it was on a later day than the writing.
 * Edits aren't stamped, so both are read in the zone the note was written in.
 */
function revisitedLabel(
  note: YearInReviewNote,
  clock: YearInReviewClock,
): string | null {
  const zone = stampZone(note, clock.timeZone);
  const edited = localParts(note.updatedAt, zone);
  if (edited.key === localParts(note.createdAt, zone).key) return null;
  return dayLabel(edited.year, edited.dayOfYear);
}

/** A ref's first verse ("Romans 8:28"), or its chapter. */
function firstVerseLabel(ref: YearInReviewRef): string {
  return formatVerseRefTitle({ ...ref, endVerse: ref.startVerse });
}

function homeLanes(
  home: HomeChapter,
  src: {
    notes: YearInReviewInput["notes"];
    links: YearInReviewInput["links"];
    highlights: YearInReviewInput["highlights"];
    memory: MemoryModel;
  },
  clock: YearInReviewClock,
): HomeLane[] {
  const inCh = (r: { book: string; chapter: number }) =>
    r.book === home.book && r.chapter === home.chapter;
  const lanes: HomeLane[] = [
    {
      name: "Notes",
      events: src.notes
        .filter((n) => n.refs.some(inCh))
        .map((n) => ({
          day: stampedParts(n, clock.timeZone).dayOfYear,
          label: `Note · ${stampLabel(n, clock)} · ${fmt(noteWordCount(n))} words`,
        })),
    },
    {
      name: "Highlights",
      events: src.highlights.filter(inCh).map((h) => ({
        day: stampedParts(h, clock.timeZone).dayOfYear,
        label: `Highlight · ${stampLabel(h, clock)} · verse ${h.verse}`,
      })),
    },
    {
      name: "Memorized",
      events: src.memory.memorized.filter(inCh).map((m) => ({
        day: m.memorizedDay,
        label: `${m.label} memorized · ${dayLabel(clock.year, m.memorizedDay)}`,
      })),
    },
    {
      name: "Links",
      events: src.links
        .filter((l) => inCh(l.a) || inCh(l.b))
        .map((l) => ({
          day: stampedParts(l, clock.timeZone).dayOfYear,
          label: `Link · ${stampLabel(l, clock)}`,
        })),
    },
  ];
  return lanes.filter((l) => l.name === "Notes" || l.events.length > 0);
}

function wordExamples(
  word: WordOfYear,
  notes: YearInReviewInput["notes"],
  phrases: Phrase[],
  memory: MemoryModel,
  clock: YearInReviewClock,
) {
  const ids = (s: "notes" | "highlights" | "verses") => new Set(word.items[s]);
  const noteIds = ids("notes");
  const hlIds = ids("highlights");
  const vIds = ids("verses");
  return {
    notes: notes
      .filter((n) => noteIds.has(n.id))
      .slice(0, 2)
      .map((n) => ({
        text: excerptAround(ownNoteText(n.text), word.word),
        meta: n.refs[0] ? firstVerseLabel(n.refs[0]) : "A note",
      })),
    highlights: phrases
      .filter((p) => hlIds.has(p.id))
      .slice(0, 3)
      .map((p) => ({
        text: p.text,
        meta: verseLabel(p),
      })),
    verses: memory.memorized
      .filter((m) => vIds.has(m.id))
      .slice(0, 3)
      .map((m) => ({
        text: m.label,
        meta: `Memorized ${dayLabel(clock.year, m.memorizedDay)}`,
      })),
  };
}

function noteMeta(note: YearInReviewNote, clock: YearInReviewClock): string {
  const ref = note.refs[0];
  const where = ref ? firstVerseLabel(ref) : "a note";
  const revisited = revisitedLabel(note, clock);
  return `Your note on ${where} · written ${stampLabel(note, clock)}${revisited ? `, revisited ${revisited}` : ""}`;
}

/**
 * How many of the 12 repeated-activity slides meet their minimums. `page`
 * counts when the marked chapter exists, whether or not Bible text loaded.
 * The Memory cap is not applied.
 */
export function repeatedActivitySlideCount(
  m: Omit<YearInReviewModel, "cards">,
): number {
  const eligible = cardEligibility(m);
  let n = 0;
  for (const id of REPEATED_ACTIVITY_CARD_IDS) {
    if (id === "page" ? m.page !== null : eligible[id]) n += 1;
  }
  return n;
}

/**
 * A year that should stay hidden: fewer than three of the 12 slides that
 * need repeated activity.
 */
export function isEmptyYear(m: Omit<YearInReviewModel, "cards">) {
  return repeatedActivitySlideCount(m) < MIN_REPEATED_ACTIVITY_CARDS;
}

function buildRecite(
  verse: YearInReviewModel["verse"],
  memory: MemoryModel,
): YearInReviewModel["recite"] {
  if (verse?.text) {
    const byHeart = memory.histories.some(
      (h) =>
        h.verse.ref.book === verse.book &&
        h.verse.ref.chapter === verse.chapter &&
        h.verse.ref.startVerse <= verse.verse &&
        h.verse.ref.endVerse >= verse.verse &&
        h.memorizedAt !== null,
    );
    if (byHeart || memory.memorized.length === 0)
      return { label: verse.label, text: verse.text, byHeart, fallback: false };
  }
  // Memory users recite their best-known verse when the verse of the year isn't memorized.
  const best = [...memory.memorized]
    .filter((m) => m.text)
    .sort(
      (a, b) =>
        Number(b.mastered) - Number(a.mastered) ||
        b.history.reviewPoints.length - a.history.reviewPoints.length,
    )[0];
  if (best?.text)
    return {
      label: best.label,
      text: best.text,
      byHeart: true,
      fallback: best.label !== verse?.label,
    };
  return verse?.text
    ? { label: verse.label, text: verse.text, byHeart: false, fallback: false }
    : null;
}

function cardEligibility(
  m: Omit<YearInReviewModel, "cards">,
): Record<CardId, boolean> {
  const t = m.totals;
  const mem = m.memory;
  const highlightMonths = m.colors.filter((c) => c.length > 0).length;
  const memorizedMonths = new Set(
    mem.memorized.map((x) => monthOfDay(m.clock.year, x.memorizedDay)),
  ).size;
  return {
    open: true,
    shelf: m.shelf.booksUsed > 0,
    home: m.home !== null,
    words: t.noteWords >= 1000,
    web: t.links >= 5,
    // Phrases and the page also wait for their Bible text.
    poem: m.phrases.length >= 10,
    page: m.page !== null && m.page.lines !== null,
    color: t.highlights >= 10 && highlightMonths >= 3,
    heart: t.memorized >= 1,
    strength: m.timeToLearn.memorizedDays !== null,
    clock: mem.tries.length >= 20,
    climb: t.memorized >= 5 && memorizedMonths >= 2,
    hard: m.hardest !== null,
    rhythm: mem.practiceDays >= 10,
    carried: mem.tries.length >= 50,
    ladder: m.ladder.started >= 5,
    word: m.word !== null,
    line: m.noteOfYear.length > 0,
    compass: m.compass.length >= 4,
    verse: m.verse !== null,
    recite: m.recite !== null,
    letter: true,
    end: true,
  };
}

function cardStatuses(m: Omit<YearInReviewModel, "cards">): CardStatus[] {
  const eligible = cardEligibility(m);
  const memoryCards = CARD_DEFS.filter(
    (c) => c.act === MEMORY_ACT && eligible[c.id],
  ).slice(0, MAX_MEMORY_CARDS);
  return CARD_DEFS.map((def) => ({
    ...def,
    shown:
      def.act === MEMORY_ACT ? memoryCards.includes(def) : eligible[def.id],
  }));
}
