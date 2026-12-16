import {
  CARD_DEFS,
  MAX_MEMORY_CARDS,
  MEMORY_PRIORITY,
  type CardDef,
  type CardId,
} from "./cards";
import { makeClock, type YirClock } from "./context";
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
import { buildLinkGraph, type LinkGraph } from "./links";
import {
  buildLadder,
  buildMemoryModel,
  climbSeries,
  findHardestWon,
  holdSnapshots,
  memorizedVerseCountForHold,
  refText,
  reviewMonths,
  type ClimbPoint,
  type HardestWon,
  type HoldSnapshot,
  type Ladder,
  type MemoryModel,
} from "./memory-stats";
import {
  buildCompass,
  buildShelf,
  findHomeChapter,
  homeIsSpread,
  noteChapters,
  notesPerBook,
  notesPerTestament,
  noteWordCount,
  chapterKey,
  wordsColumns,
  type CompassMonth,
  type HomeChapter,
  type ShelfModel,
  type WordsColumn,
} from "./notes";
import {
  MIN_NOTE_WORDS,
  pickNotesOfYear,
  type NoteOfYear,
} from "./note-of-year";
import type { YirInput } from "./types";
import { findVerseOfYear, type VerseOfYear } from "./verse-of-year";
import {
  excerptAround,
  findWordOfYear,
  type WordItem,
  type WordOfYear,
} from "./words";
import { stampInYear, stampedParts } from "./stamp";
import { zonedYearRange } from "./year-range";

export type HomeLane = {
  name: string;
  events: { day: number; label: string }[];
};

export type CardStatus = CardDef & {
  shown: boolean;
  /** Why it's skipped (or, for Memory, not picked). */
  reason?: string;
  /** Raw numbers behind the card, for the notes panel. */
  numbers: [string, string | number][];
  /** Memory priority rank (1-based), for Memory cards. */
  priority?: number;
};

export type YirModel = {
  clock: YirClock;
  yearStart: number;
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
  phrasesPending: number;
  /** `lines` is the chapter's text, null while it loads. */
  page: (MarkedPage & { lines: PageVerse[] | null }) | null;
  colors: ColorTile[][];
  memory: MemoryModel;
  hold: HoldSnapshot[];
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
  memoryPicked: CardId[];
};

const fmt = (n: number) => n.toLocaleString("en-US");

function inYearOf(clock: YirClock) {
  return (ts: number) => {
    const d = clock.day(ts);
    return d >= 0 && d < clock.days;
  };
}

export function buildYearInReview(input: YirInput): YirModel {
  const clock = makeClock(input.year, input.timeZone, input.now);
  const { start: yearStart } = zonedYearRange(input.year, input.timeZone);
  const inYear = inYearOf(clock);
  const notes = input.notes.filter((n) =>
    stampInYear(n, input.year, input.timeZone),
  );
  const links = input.links.filter((l) => inYear(l.createdAt));
  const highlights = input.highlights.filter((h) =>
    stampInYear(h, input.year, input.timeZone),
  );
  const hearts = input.hearts.filter((h) => inYear(h.createdAt));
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
  const phrases = buildPhrases(highlights, texts);
  const pageBase = findMarkedPage(highlights);
  const page = pageBase
    ? { ...pageBase, lines: pageSegments(pageBase, highlights, texts) }
    : null;
  const colors = colorMonths(highlights, clock);

  const hold = holdSnapshots(memory, clock, yearStart);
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
        revisited:
          clock.parts(n.updatedAt).key !== clock.parts(n.createdAt).key,
      };
    }),
    word?.word ?? null,
  ).map((l) => ({ ...l, meta: noteMeta(l, notes, clock) }));

  const writingDays: number[] = [];
  const addDay = (ts: number) => {
    const d = clock.day(ts);
    if (d >= 0 && d < clock.days) writingDays.push(d);
  };
  notes.forEach((n) => {
    const p = stampedParts(n, input.timeZone);
    if (p.year === clock.year) writingDays.push(p.dayOfYear);
  });
  highlights.forEach((h) => {
    const p = stampedParts(h, input.timeZone);
    if (p.year === clock.year) writingDays.push(p.dayOfYear);
  });
  links.forEach((l) => addDay(l.createdAt));
  const memoryDayList: number[] = [];
  memory.dayCounts.forEach((n, d) => {
    if (n > 0) memoryDayList.push(d);
  });
  const compass = buildCompass(notes, clock, memoryDayList, writingDays);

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

  const partial: Omit<YirModel, "cards" | "memoryPicked"> = {
    clock,
    yearStart,
    totals,
    shelf,
    home,
    words: { total: noteWords, ...wordsColumns(noteWords) },
    graph,
    phrases,
    phrasesPending: highlights.length - phrases.length,
    page,
    colors,
    memory,
    hold,
    climb,
    hardest,
    ladder,
    word,
    noteOfYear,
    compass,
    usesMemory,
    verse,
    recite,
  };
  const { cards, memoryPicked } = cardStatuses(partial);
  return { ...partial, cards, memoryPicked };
}

function homeLanes(
  home: HomeChapter,
  src: {
    notes: YirInput["notes"];
    links: YirInput["links"];
    highlights: YirInput["highlights"];
    memory: MemoryModel;
  },
  clock: YirClock,
): HomeLane[] {
  const inCh = (r: { book: string; chapter: number }) =>
    r.book === home.book && r.chapter === home.chapter;
  const when = (ts: number) => {
    const p = clock.parts(ts);
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month]} ${p.day}`;
  };
  const whenStamp = (item: {
    createdAt?: number;
    t?: number;
    localDate?: string;
    timeZone?: string;
  }) => {
    const p = stampedParts(item, clock.timeZone);
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month]} ${p.day}`;
  };
  const lanes: HomeLane[] = [
    {
      name: "Notes",
      events: src.notes
        .filter((n) => n.refs.some(inCh))
        .map((n) => ({
          day: stampedParts(n, clock.timeZone).dayOfYear,
          label: `Note · ${whenStamp(n)} · ${fmt(noteWordCount(n))} words`,
        })),
    },
    {
      name: "Highlights",
      events: src.highlights.filter(inCh).map((h) => ({
        day: stampedParts(h, clock.timeZone).dayOfYear,
        label: `Highlight · ${whenStamp(h)} · verse ${h.verse}`,
      })),
    },
    {
      name: "Memorized",
      events: src.memory.memorized.filter(inCh).map((m) => ({
        day: clock.day(m.memorizedAt),
        label: `${m.label} memorized · ${when(m.memorizedAt)}`,
      })),
    },
    {
      name: "Links",
      events: src.links
        .filter((l) => inCh(l.a) || inCh(l.b))
        .map((l) => ({
          day: clock.day(l.createdAt),
          label: `Link · ${when(l.createdAt)}`,
        })),
    },
  ];
  return lanes.filter((l) => l.name === "Notes" || l.events.length > 0);
}

function wordExamples(
  word: WordOfYear,
  notes: YirInput["notes"],
  phrases: Phrase[],
  memory: MemoryModel,
  clock: YirClock,
) {
  const ids = (s: "notes" | "highlights" | "verses") => new Set(word.items[s]);
  const noteIds = ids("notes");
  const hlIds = ids("highlights");
  const vIds = ids("verses");
  const firstRef = (n: YirInput["notes"][number]) => n.refs[0];
  const label = (
    r:
      | {
          book: string;
          chapter: number;
          startVerse: number;
          endVerse: number;
          scope?: "chapter";
        }
      | undefined,
  ) =>
    r
      ? `${r.book === "Psalms" ? "Psalm" : r.book} ${r.chapter}${r.scope === "chapter" ? "" : `:${r.startVerse}`}`
      : "A note";
  const when = (ts: number) => {
    const p = clock.parts(ts);
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month]} ${p.day}`;
  };
  return {
    notes: notes
      .filter((n) => noteIds.has(n.id))
      .slice(0, 2)
      .map((n) => ({
        text: excerptAround(n.text, word.word),
        meta: label(firstRef(n)),
      })),
    highlights: phrases
      .filter((p) => hlIds.has(p.id))
      .slice(0, 3)
      .map((p) => ({
        text: p.text,
        meta: `${p.book === "Psalms" ? "Psalm" : p.book} ${p.chapter}:${p.verse}`,
      })),
    verses: memory.memorized
      .filter((m) => vIds.has(m.id))
      .slice(0, 3)
      .map((m) => ({
        text: m.label,
        meta: `Memorized ${when(m.memorizedAt)}`,
      })),
  };
}

function noteMeta(
  l: NoteOfYear,
  notes: YirInput["notes"],
  clock: YirClock,
): string {
  const revisited =
    clock.parts(l.updatedAt).key !== clock.parts(l.createdAt).key;
  const note = notes.find((n) => n.id === l.noteId);
  const r = note?.refs[0];
  const where = r
    ? `${r.book === "Psalms" ? "Psalm" : r.book} ${r.chapter}${r.scope === "chapter" ? "" : `:${r.startVerse}`}`
    : "a note";
  const d = (ts: number) => {
    const p = clock.parts(ts);
    return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][p.month]} ${p.day}`;
  };
  return `Your note on ${where} · written ${d(l.createdAt)}${revisited ? `, revisited ${d(l.updatedAt)}` : ""}`;
}

/**
 * A year with nothing to look back on: no notes, highlights, links, hearts,
 * memorized verses or passages, and no Memory practice.
 */
export function isEmptyYear(m: Pick<YirModel, "totals" | "usesMemory">) {
  const t = m.totals;
  return (
    !m.usesMemory &&
    t.notes + t.highlights + t.links + t.hearts + t.memorized + t.passages === 0
  );
}

function buildRecite(
  verse: YirModel["verse"],
  memory: MemoryModel,
): YirModel["recite"] {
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

type Partial = Omit<YirModel, "cards" | "memoryPicked">;

function cardStatuses(m: Partial): {
  cards: CardStatus[];
  memoryPicked: CardId[];
} {
  const t = m.totals;
  const mem = m.memory;
  const highlightMonths = m.colors.filter((c) => c.length > 0).length;
  const memorizedMonths = new Set(
    mem.memorized.map((x) => m.clock.month(x.memorizedAt)),
  ).size;
  const holdVerses = memorizedVerseCountForHold(mem);
  const holdMonths = reviewMonths(mem, m.clock);
  const noteMonths = m.compass.length;
  const noMemory = "Didn’t use Memory this year.";

  const rules: Record<
    CardId,
    () => { ok: boolean; reason?: string; numbers: [string, string | number][] }
  > = {
    open: () => ({
      ok: true,
      numbers: [
        ["Notes", t.notes],
        ["Highlights", t.highlights],
        ["Links", t.links],
        ["Memorized", t.memorized],
      ],
    }),
    shelf: () => ({
      ok: m.shelf.booksUsed > 0,
      reason: "No notes or memorized verses.",
      numbers: [
        ["Unit", m.shelf.unit],
        ["Books", m.shelf.booksUsed],
        ["Max per book", m.shelf.max],
        ["Top", m.shelf.top.join(", ") || "—"],
      ],
    }),
    home: () => ({
      ok: m.home !== null,
      reason: "No chapter with 3 or more notes.",
      numbers: m.home
        ? [
            ["Chapter", `${m.home.book} ${m.home.chapter}`],
            ["Notes", m.home.noteCount],
            ["Months", m.home.months.length],
            ["Days", m.home.days],
            [
              "Layout",
              homeIsSpread(m.home) ? "timeline + rankings" : "rankings",
            ],
          ]
        : [],
    }),
    words: () => ({
      ok: t.noteWords >= 1000,
      reason: `${fmt(t.noteWords)} words, needs 1,000.`,
      numbers: [
        ["Words", t.noteWords],
        ["Notes", t.notes],
      ],
    }),
    web: () => ({
      ok: t.links >= 5,
      reason: `${t.links} links, needs 5.`,
      numbers: [
        ["Links", t.links],
        [
          "Hub",
          m.graph.hub ? `${m.graph.hub.label} (${m.graph.hub.count})` : "—",
        ],
      ],
    }),
    poem: () => ({
      ok: t.highlights >= 10 && m.phrases.length >= 10,
      reason:
        t.highlights < 10
          ? `${t.highlights} highlights, needs 10.`
          : `Waiting for verse text (${m.phrases.length} of ${t.highlights} loaded).`,
      numbers: [
        ["Highlights", t.highlights],
        ["Phrases with text", m.phrases.length],
      ],
    }),
    page: () => ({
      ok: m.page !== null && m.page.lines !== null,
      reason: m.page
        ? "Waiting for the chapter text."
        : "No chapter with 3 or more highlights.",
      numbers: m.page
        ? [
            ["Chapter", `${m.page.book} ${m.page.chapter}`],
            ["Highlights", m.page.count],
            ["Verses marked", m.page.verses],
            ["Verses in chapter", m.page.lines?.length ?? "loading"],
          ]
        : [],
    }),
    color: () => ({
      ok: t.highlights >= 10 && highlightMonths >= 3,
      reason:
        t.highlights < 10
          ? `${t.highlights} highlights, needs 10.`
          : `${highlightMonths} months with highlights, needs 3.`,
      numbers: [
        ["Highlights", t.highlights],
        ["Months", highlightMonths],
      ],
    }),
    heart: () => ({
      ok: t.memorized >= 1,
      reason: mem.tries.length
        ? "No verse reached Memorized this year."
        : noMemory,
      numbers: [
        ["Memorized", t.memorized],
        ["Mastered", mem.masteredCount],
        ["Passages", t.passages],
        ["Words", mem.memorizedWords],
      ],
    }),
    strength: () => ({
      ok: holdVerses >= 5 && holdMonths >= 3,
      reason: `${holdVerses} memorized verses with reviews in ${holdMonths} months, needs 5 in 3.`,
      numbers: [
        ["Verses", holdVerses],
        ["Review months", holdMonths],
      ],
    }),
    clock: () => ({
      ok: mem.tries.length >= 20,
      reason: `${mem.tries.length} tries, needs 20.`,
      numbers: [
        ["Tries", mem.tries.length],
        ["Peak hour", mem.hours.indexOf(Math.max(...mem.hours))],
      ],
    }),
    climb: () => ({
      ok: t.memorized >= 5 && memorizedMonths >= 2,
      reason: `${t.memorized} memorized across ${memorizedMonths} months, needs 5 across 2.`,
      numbers: [
        ["Memorized", t.memorized],
        ["Months", memorizedMonths],
        ["Layout", t.memorized <= 15 ? "steps" : "area"],
      ],
    }),
    hard: () => ({
      ok: m.hardest !== null,
      reason: "No verse took 3+ slips or 20+ tries.",
      numbers: m.hardest
        ? [
            ["Verse", m.hardest.label],
            ["Tries", m.hardest.tries.length],
            ["Slips", m.hardest.slips],
          ]
        : [],
    }),
    rhythm: () => ({
      ok: mem.practiceDays >= 10,
      reason: `${mem.practiceDays} practice days, needs 10.`,
      numbers: [
        ["Days", mem.practiceDays],
        ["Longest streak", mem.streak.len],
      ],
    }),
    carried: () => ({
      ok: mem.tries.length >= 50,
      reason: `${mem.tries.length} tries, needs 50.`,
      numbers: [
        ["Words recited", mem.wordsRecited],
        ["Minutes", mem.minutes],
      ],
    }),
    ladder: () => ({
      ok: m.ladder.started >= 5,
      reason: `${m.ladder.started} verses started, needs 5.`,
      numbers: m.ladder.rungs.map((r) => [r.label, r.count]),
    }),
    word: () => ({
      ok: m.word !== null,
      reason:
        "No word showed up in at least two of notes, highlights and memorized verses.",
      numbers: m.word
        ? [
            ["Word", m.word.word],
            ["Notes", m.word.counts.notes],
            ["Highlights", m.word.counts.highlights],
            ["Verses", m.word.counts.verses],
            ["Runner-up", m.word.runnerUp ?? "—"],
          ]
        : [],
    }),
    line: () => ({
      ok: m.noteOfYear.length > 0,
      reason: `No note with ${MIN_NOTE_WORDS}+ words of your own.`,
      numbers: m.noteOfYear.map((c, i) => [
        `#${i + 1} (${c.score})`,
        c.reasons.join("; "),
      ]),
    }),
    compass: () => ({
      ok: noteMonths >= 4,
      reason: `Notes in ${noteMonths} months, needs 4.`,
      numbers: [
        ["Months", noteMonths],
        ["Memory axis", m.usesMemory ? "yes" : "no"],
      ],
    }),
    verse: () => ({
      ok: m.verse !== null,
      reason: "No verse-level activity.",
      numbers: m.verse
        ? [
            ["Verse", m.verse.label],
            ["Kinds", m.verse.kinds.join(", ")],
            ["Days", m.verse.days],
          ]
        : [],
    }),
    recite: () => ({
      ok: m.recite !== null,
      reason: "No verse text yet.",
      numbers: m.recite
        ? [
            ["Verse", m.recite.label],
            ["By heart", m.recite.byHeart ? "yes" : "no"],
          ]
        : [],
    }),
    letter: () => ({ ok: true, numbers: [] }),
    end: () => ({ ok: true, numbers: [] }),
  };

  const memoryPicked: CardId[] = [];
  const cards: CardStatus[] = CARD_DEFS.map((def) => {
    const r = rules[def.id]();
    const rank = MEMORY_PRIORITY.indexOf(def.id);
    if (rank < 0)
      return {
        ...def,
        shown: r.ok,
        reason: r.ok ? undefined : r.reason,
        numbers: r.numbers,
      };
    return {
      ...def,
      shown: r.ok,
      reason: r.ok ? undefined : r.reason,
      numbers: r.numbers,
      priority: rank + 1,
    };
  });
  for (const id of MEMORY_PRIORITY) {
    const card = cards.find((c) => c.id === id);
    if (!card?.shown) continue;
    if (memoryPicked.length < MAX_MEMORY_CARDS) memoryPicked.push(id);
    else {
      card.shown = false;
      card.reason = `Eligible, but ${MAX_MEMORY_CARDS} Memory cards higher on the list were picked.`;
    }
  }
  // Memory cards show in priority order.
  const ordered = [
    ...cards.filter((c) => c.act < 3),
    ...MEMORY_PRIORITY.map((id) => cards.find((c) => c.id === id)).filter(
      (c): c is CardStatus => !!c,
    ),
    ...cards.filter((c) => c.act > 3),
  ];
  return { cards: ordered, memoryPicked };
}
