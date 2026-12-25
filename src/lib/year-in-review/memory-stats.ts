import { compareBibleOrder } from "./books";
import type { YearInReviewClock } from "./context";
import { refLabel } from "./links";
import { buildVerseHistory, type VerseHistory } from "./memory-history";
import { countWords } from "./notes";
import {
  verseKey,
  type YearInReviewMemory,
  type YearInReviewPassage,
  type YearInReviewTexts,
  type YearInReviewVerseMemory,
} from "./types";
import {
  calendarDaysBetween,
  stampInYear,
  stampLocalDate,
  stampedParts,
} from "./stamp";

/** A verse's ESV text (all verses of its range), or null while loading. */
export function refText(
  ref: { book: string; chapter: number; startVerse: number; endVerse: number },
  texts: YearInReviewTexts,
): string | null {
  const parts: string[] = [];
  for (let v = ref.startVerse; v <= ref.endVerse; v++) {
    const t = texts.get(verseKey(ref.book, ref.chapter, v));
    if (t === undefined) return null;
    parts.push(t);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export type MemorizedVerse = {
  id: string;
  label: string;
  book: string;
  chapter: number;
  verse: number;
  text: string | null;
  words: number;
  memorizedAt: number;
  /** Day-of-year it was memorized, by its stamp. */
  memorizedDay: number;
  mastered: boolean;
  history: VerseHistory;
};

export type MemorizedPassage = {
  id: string;
  name: string;
  memorizedAt: number;
  /** Day-of-year it was memorized, by its stamp. */
  memorizedDay: number;
  words: number;
  text: string | null;
  mastered: boolean;
  book: string;
  chapter: number;
  verse: number;
};

export type Try = {
  t: number;
  durationMs: number;
  words: number;
  verseId?: string;
  localDate?: string;
  timeZone?: string;
};

export type MemoryModel = {
  histories: VerseHistory[];
  memorized: MemorizedVerse[];
  passages: MemorizedPassage[];
  masteredCount: number;
  memorizedWords: number;
  tries: Try[];
  /** Tries per day-of-year. */
  dayCounts: number[];
  practiceDays: number;
  streak: { len: number; start: number };
  hours: number[];
  weekdays: number[];
  wordsRecited: number;
  minutes: number;
  /** Verses with a counted try or memorized in the year. */
  activeVerses: VerseHistory[];
};

const DEFAULT_VERSE_WORDS = 24;

function wordsOf(text: string | null): number {
  return text ? countWords(text) : DEFAULT_VERSE_WORDS;
}

function passageText(
  p: YearInReviewPassage,
  texts: YearInReviewTexts,
): string | null {
  const parts: string[] = [];
  for (const piece of p.pieces) {
    const t = refText(piece, texts);
    if (t === null) return null;
    parts.push(t);
  }
  return parts.join(" ");
}

export function passageLabelRef(p: YearInReviewPassage) {
  const first = p.pieces[0];
  return first
    ? { book: first.book, chapter: first.chapter, verse: first.startVerse }
    : { book: "Genesis", chapter: 1, verse: 1 };
}

export function longestStreak(on: readonly boolean[]): {
  len: number;
  start: number;
} {
  let best = 0;
  let bestStart = 0;
  let cur = 0;
  let curStart = 0;
  on.forEach((v, i) => {
    if (v) {
      if (cur === 0) curStart = i;
      cur++;
      if (cur > best) {
        best = cur;
        bestStart = curStart;
      }
    } else cur = 0;
  });
  return { len: best, start: bestStart };
}

/** Day-of-year of a local date: -1 before the year, `clock.days` after it. */
function dayOfDate(localDate: string, clock: YearInReviewClock): number {
  const p = stampedParts({ localDate }, clock.timeZone);
  if (p.year === clock.year) return p.dayOfYear;
  return p.year < clock.year ? -1 : clock.days;
}

function tryInYear(
  item: { t: number; localDate?: string; timeZone?: string },
  clock: YearInReviewClock,
): boolean {
  return stampInYear(item, clock.year, clock.timeZone);
}

export function buildMemoryModel(
  memory: YearInReviewMemory,
  texts: YearInReviewTexts,
  clock: YearInReviewClock,
): MemoryModel {
  const histories = memory.verses.map((v) => buildVerseHistory(v, clock));
  const textById = new Map<string, string | null>();
  for (const v of memory.verses) textById.set(v.id, refText(v.ref, texts));

  const memorized: MemorizedVerse[] = histories
    .flatMap((h) => {
      if (!h.memorizedThisYear) return [];
      if (h.memorizedAt === null || h.memorizedDate === null) return [];
      const v = h.verse;
      const text = textById.get(v.id) ?? null;
      return [
        {
          id: v.id,
          label: refLabel(v.ref),
          book: v.ref.book,
          chapter: v.ref.chapter,
          verse: v.ref.startVerse,
          text,
          words: wordsOf(text),
          memorizedAt: h.memorizedAt,
          memorizedDay: dayOfDate(h.memorizedDate, clock),
          mastered: v.status === "mastered",
          history: h,
        },
      ];
    })
    .sort(compareBibleOrder);

  const passages: MemorizedPassage[] = memory.passages.flatMap((p) => {
    if (p.status === "building" || p.memorizedAt === undefined) return [];
    const memorizedDay = dayOfDate(
      stampLocalDate(
        {
          t: p.memorizedAt,
          localDate: p.memorizedLocalDate,
          timeZone: p.memorizedTimeZone,
        },
        clock.timeZone,
      ),
      clock,
    );
    if (memorizedDay < 0 || memorizedDay >= clock.days) return [];
    const text = passageText(p, texts);
    const verses = p.pieces.reduce(
      (s, x) => s + x.endVerse - x.startVerse + 1,
      0,
    );
    return [
      {
        id: p.id,
        name: p.name,
        memorizedAt: p.memorizedAt,
        memorizedDay,
        words: text ? countWords(text) : verses * DEFAULT_VERSE_WORDS,
        text,
        mastered: p.status === "mastered",
        ...passageLabelRef(p),
      },
    ];
  });

  const tries: Try[] = [];
  for (const v of memory.verses) {
    const words = wordsOf(textById.get(v.id) ?? null);
    for (const t of v.tries) {
      if (!tryInYear(t, clock)) continue;
      // A Read step shows the verse; nothing is recited.
      const recited = !(t.mode === "learn" && t.stage === 0);
      tries.push({
        t: t.t,
        durationMs: t.durationMs ?? 0,
        words: recited ? words : 0,
        verseId: v.id,
        ...(t.localDate !== undefined ? { localDate: t.localDate } : {}),
        ...(t.timeZone !== undefined ? { timeZone: t.timeZone } : {}),
      });
    }
  }
  for (const p of memory.passages) {
    const text = passageText(p, texts);
    const total = text ? countWords(text) : DEFAULT_VERSE_WORDS * 4;
    const pieceWords = total / Math.max(1, p.pieces.length);
    for (const t of p.tries) {
      if (!tryInYear(t, clock)) continue;
      tries.push({
        t: t.t,
        durationMs: t.durationMs ?? 0,
        words: Math.round(t.kind === "review" ? total : pieceWords),
        ...(t.localDate !== undefined ? { localDate: t.localDate } : {}),
        ...(t.timeZone !== undefined ? { timeZone: t.timeZone } : {}),
      });
    }
  }
  tries.sort((a, b) => a.t - b.t);

  const dayCounts = new Array<number>(clock.days).fill(0);
  const hours = new Array<number>(24).fill(0);
  const weekdays = new Array<number>(7).fill(0);
  for (const t of tries) {
    const p = stampedParts(t, clock.timeZone);
    if (p.year !== clock.year) continue;
    dayCounts[p.dayOfYear] = (dayCounts[p.dayOfYear] ?? 0) + 1;
    hours[p.hour] = (hours[p.hour] ?? 0) + 1;
  }
  dayCounts.forEach((n, d) => {
    if (n > 0) {
      const wd = new Date(Date.UTC(clock.year, 0, 1 + d)).getUTCDay();
      weekdays[wd] = (weekdays[wd] ?? 0) + 1;
    }
  });

  const activeVerses = histories.filter(
    (h) =>
      h.memorizedThisYear || h.verse.tries.some((t) => tryInYear(t, clock)),
  );

  return {
    histories,
    memorized,
    passages,
    masteredCount: memorized.filter((m) => m.mastered).length,
    memorizedWords: memorized.reduce((s, m) => s + m.words, 0),
    tries,
    dayCounts,
    practiceDays: dayCounts.filter((n) => n > 0).length,
    streak: longestStreak(dayCounts.map((n) => n > 0)),
    hours,
    weekdays,
    wordsRecited: tries.reduce((s, t) => s + t.words, 0),
    minutes: Math.round(tries.reduce((s, t) => s + t.durationMs, 0) / 60000),
    activeVerses,
  };
}

export type TimeToLearn = {
  memorizedDays: number | null;
  masteredDays: number | null;
  memorizedCount: number;
  masteredCount: number;
};

function averageRoundedDays(spans: number[]): number | null {
  if (spans.length === 0) return null;
  return Math.round(spans.reduce((s, d) => s + d, 0) / spans.length);
}

/** Average local calendar days from first practice to Memorized / Mastered. */
export function buildTimeToLearn(model: MemoryModel): TimeToLearn {
  const memoSpans: number[] = [];
  const mastSpans: number[] = [];
  for (const h of model.histories) {
    if (!h.startedThisYear || h.firstTryDate === null) continue;
    if (h.memorizedThisYear && h.memorizedDate !== null) {
      const days = calendarDaysBetween(h.firstTryDate, h.memorizedDate);
      if (days >= 0) memoSpans.push(days);
    }
    if (h.masteredThisYear && h.masteredDate !== null) {
      const days = calendarDaysBetween(h.firstTryDate, h.masteredDate);
      if (days >= 0) mastSpans.push(days);
    }
  }
  return {
    memorizedDays: averageRoundedDays(memoSpans),
    masteredDays: averageRoundedDays(mastSpans),
    memorizedCount: memoSpans.length,
    masteredCount: mastSpans.length,
  };
}

/** Visible phrasing for a rounded whole-day average. */
export function timeToLearnPhrase(days: number): string {
  if (days <= 0) return "the same day";
  if (days === 1) return "1 day";
  return `${days} days`;
}

export type ClimbPoint = { day: number; memorized: number; mastered: number };

/** Daily totals of verses Memorized (and Mastered) this year. */
export function climbSeries(
  model: MemoryModel,
  clock: YearInReviewClock,
): ClimbPoint[] {
  const memoDays = model.memorized.map((m) => m.memorizedDay);
  const mastDays = model.memorized.flatMap((m) =>
    m.history.masteredDate === null
      ? []
      : [Math.max(0, dayOfDate(m.history.masteredDate, clock))],
  );
  // A stamp from a zone ahead of the viewer's can be later than their today.
  const last = Math.max(
    0,
    clock.today,
    ...memoDays,
    ...mastDays.filter((d) => d < clock.days),
  );
  const out: ClimbPoint[] = [];
  for (let d = 0; d <= last; d++) {
    out.push({
      day: d,
      memorized: memoDays.filter((x) => x <= d).length,
      mastered: mastDays.filter((x) => x <= d).length,
    });
  }
  return out;
}

export type HardestWon = {
  verse: YearInReviewVerseMemory;
  label: string;
  /** `day` is the day-of-year, by the try's stamp. */
  tries: { day: number; accuracy: number; mode: string }[];
  /** The try it was memorized on, or -1 if that was before this year. */
  memorizedIndex: number;
  slips: number;
  mastered: boolean;
  lastStrong: number;
};

/** A verse that reached Memorized after 3+ slips or 20+ counted tries. */
export function findHardestWon(
  model: MemoryModel,
  clock: YearInReviewClock,
): HardestWon | null {
  let best: HardestWon | null = null;
  let bestScore = -1;
  for (const h of model.histories) {
    const v = h.verse;
    if (v.status !== "reviewing" && v.status !== "mastered") continue;
    if (h.memorizedAt === null) continue;
    const tries = v.tries
      .filter(
        (t) => tryInYear(t, clock) && !(t.mode === "learn" && t.stage === 0),
      )
      .sort((a, b) => a.t - b.t);
    const slips = tries.filter(
      (t) =>
        t.mode === "review" && t.t > (h.memorizedAt ?? 0) && t.accuracy < 60,
    ).length;
    if (slips < 3 && tries.length < 20) continue;
    const score = slips * 3 + tries.length;
    if (score <= bestScore) continue;
    bestScore = score;
    let lastStrong = 0;
    for (
      let i = tries.length - 1;
      i >= 0 && (tries[i]?.accuracy ?? 0) >= 95;
      i--
    ) {
      lastStrong++;
    }
    best = {
      verse: v,
      label: refLabel(v.ref),
      tries: tries.map((t) => ({
        day: stampedParts(t, clock.timeZone).dayOfYear,
        accuracy: t.accuracy,
        mode: t.mode,
      })),
      memorizedIndex: h.memorizedThisYear
        ? tries.findIndex((t) => t.t >= (h.memorizedAt ?? 0))
        : -1,
      slips,
      mastered: v.status === "mastered",
      lastStrong,
    };
  }
  return best;
}

export type Ladder = {
  started: number;
  rungs: { label: string; count: number; tone: "learn" | "memo" | "mast" }[];
  avgDaysToMemorized: number | null;
  stillLearning: number;
};

/** How far each verse started this year got. */
export function buildLadder(model: MemoryModel): Ladder {
  const started = model.histories.filter((h) => h.startedThisYear);
  const stageOf = (h: VerseHistory) =>
    Math.max(
      h.verse.learnStage,
      ...h.verse.tries.filter((t) => t.mode === "learn").map((t) => t.stage),
    );
  const memo = started.filter((h) => h.memorizedThisYear);
  const durations = memo
    .map((h) => ((h.memorizedAt ?? 0) - (h.firstTryAt ?? 0)) / 86_400_000)
    .filter((d) => d >= 0);
  const reached = (min: number) =>
    started.filter((h) => h.memorizedThisYear || stageOf(h) >= min).length;
  return {
    started: started.length,
    rungs: [
      { label: "Read", count: started.length, tone: "learn" },
      { label: "First letters", count: reached(1), tone: "learn" },
      { label: "Fill in the blanks", count: reached(2), tone: "learn" },
      { label: "From memory", count: reached(3), tone: "learn" },
      { label: "Memorized", count: memo.length, tone: "memo" },
      {
        label: "Mastered",
        count: memo.filter((h) => h.verse.status === "mastered").length,
        tone: "mast",
      },
    ],
    avgDaysToMemorized: durations.length
      ? Math.round(
          (durations.reduce((s, d) => s + d, 0) / durations.length) * 10,
        ) / 10
      : null,
    stillLearning: started.filter((h) => !h.memorizedThisYear).length,
  };
}
