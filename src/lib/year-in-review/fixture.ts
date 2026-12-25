import { BOOK_STATS, bookIndex } from "./books";
import {
  NOTE_SENTENCES,
  SAMPLE_HIGHLIGHTS,
  SAMPLE_VERSES,
} from "./fixture-texts";
import type { SampleProfile } from "./search";
import {
  verseKey,
  type YearInReviewHeart,
  type YearInReviewHighlight,
  type YearInReviewInput,
  type YearInReviewLink,
  type YearInReviewNote,
  type YearInReviewPassage,
  type YearInReviewRef,
  type YearInReviewTry,
  type YearInReviewVerseMemory,
} from "./types";

/**
 * Sample data for `?sample=1`, ported from the design mock. It produces the
 * same raw shapes the Convex queries return, so the real builders and cards
 * render it. Profiles:
 * - full: notes, highlights, links, Memory and passages, a heavy year;
 * - reduced: a realistic light year (~12 notes, ~15 highlights, ~10 verses);
 * - notes: notes, highlights and links, no Memory;
 * - memory: Memory and passages, no notes.
 */

const DAY = 86_400_000;
/** Hour-of-day weights for sample tries (an early-morning memorizer). */
const HOURS = [
  0, 0, 0, 0, 1, 6, 22, 14, 6, 3, 2, 2, 4, 3, 2, 2, 2, 3, 4, 6, 9, 11, 7, 2,
];

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const ref = (
  book: string,
  chapter: number,
  verse: number,
  end = verse,
): YearInReviewRef => ({
  book,
  chapter,
  startVerse: verse,
  endVerse: end,
});

export function sampleNow(year: number): number {
  return Date.UTC(year, 11, 10, 18);
}

export function buildSampleInput(
  profile: SampleProfile,
  year: number,
): YearInReviewInput {
  const rand = rng(profile === "reduced" ? 29 : 11);
  const at = (day: number, hour = 8 + Math.floor(rand() * 12)) =>
    Date.UTC(year, 0, 1 + day, hour, Math.floor(rand() * 60));
  const today = Math.round((sampleNow(year) - Date.UTC(year, 0, 1)) / DAY);
  const texts = new Map<string, string>(
    Object.entries(SAMPLE_VERSES).map(([k, v]) => [k, v]),
  );
  const small = profile === "reduced";
  const withNotes = profile !== "memory";
  const withMemory = profile !== "notes";

  const notes = withNotes ? sampleNotes(small, year, at, rand, today) : [];
  const links = withNotes ? sampleLinks(small, at, rand, today) : [];
  const highlights = withNotes
    ? sampleHighlights(small, at, rand, today, texts)
    : [];
  const hearts: YearInReviewHeart[] = withNotes
    ? [
        { ref: ref("Romans", 8, 28), createdAt: at(250) },
        { ref: ref("Psalms", 46, 10), createdAt: at(100) },
      ]
    : [];
  const memory = withMemory
    ? sampleMemory(small, year, rand, today, texts)
    : { verses: [], passages: [] };
  return {
    year,
    timeZone: "UTC",
    now: sampleNow(year),
    notes,
    links,
    highlights,
    hearts,
    memory,
    texts,
  };
}

function pickSentences(
  rand: () => number,
  words: number,
  mustInclude?: string,
): string {
  const out: string[] = mustInclude ? [mustInclude] : [];
  let count = mustInclude ? mustInclude.split(/\s+/).length : 0;
  while (count < words) {
    const s =
      NOTE_SENTENCES[3 + Math.floor(rand() * (NOTE_SENTENCES.length - 3))] ??
      "";
    out.push(s);
    count += s.split(/\s+/).length;
  }
  // A paragraph break every few sentences.
  return out.map((s, i) => (i > 0 && i % 4 === 0 ? `\n${s}` : s)).join(" ");
}

function sampleNotes(
  small: boolean,
  _year: number,
  at: (d: number, h?: number) => number,
  rand: () => number,
  today: number,
): YearInReviewNote[] {
  const byBook: [string, number][] = small
    ? [
        ["Romans", 4],
        ["Psalms", 3],
        ["John", 2],
        ["Ephesians", 2],
        ["Lamentations", 1],
      ]
    : [
        ["Romans", 14],
        ["John", 8],
        ["Psalms", 7],
        ["Ephesians", 6],
        ["Genesis", 4],
        ["Isaiah", 4],
        ["Matthew", 4],
        ["Hebrews", 3],
        ["Philippians", 3],
        ["2 Corinthians", 2],
        ["Luke", 2],
        ["Acts", 1],
        ["Lamentations", 1],
        ["Proverbs", 1],
        ["1 John", 1],
      ];
  const notes: YearInReviewNote[] = [];
  let homeLeft = small ? 3 : 9;
  // The light year's home chapter notes come from one sitting, so that
  // profile shows the rankings layout; the full year's are spread out.
  const homeDays = small
    ? [250, 250, 250]
    : [22, 61, 95, 130, 160, 200, 250, 256, 300];
  const special: Record<string, [string, number, number, number, number]> = {
    0: ["Ephesians", 2, 8, 67, 213],
    1: ["Romans", 8, 28, 256, 256],
    2: ["2 Corinthians", 12, 9, 171, 171],
  };
  let i = 0;
  for (const [book, n] of byBook) {
    const chapters = BOOK_STATS[bookIndex(book)]?.chapters ?? 1;
    for (let k = 0; k < n; k++, i++) {
      const sp = special[String(i)];
      let r: YearInReviewRef;
      let created: number;
      let updated: number;
      let lead: string | undefined;
      if (sp && !small) {
        r = ref(sp[0], sp[1], sp[2]);
        created = at(sp[3]);
        updated = at(sp[4]);
        lead = NOTE_SENTENCES[i];
      } else if (book === "Romans" && homeLeft > 0) {
        const d = homeDays[homeDays.length - homeLeft] ?? 100;
        homeLeft--;
        r = ref(
          "Romans",
          8,
          [28, 1, 18, 39, 26, 28, 31, 37, 28][homeLeft] ?? 28,
        );
        created = at(d);
        updated = rand() < 0.3 ? at(Math.min(today, d + 20)) : created;
        if (small && homeLeft === 0) lead = NOTE_SENTENCES[1];
      } else {
        const ch = 1 + Math.floor(rand() * chapters);
        r = ref(book, ch, 1 + Math.floor(rand() * 12));
        const d = Math.floor(rand() * today);
        created = at(d);
        updated =
          rand() < 0.2
            ? at(Math.min(today, d + 3 + Math.floor(rand() * 40)))
            : created;
        if (small && i === 6) lead = NOTE_SENTENCES[0];
        if (small && i === 9) lead = NOTE_SENTENCES[2];
      }
      const words = small
        ? 90 + Math.floor(rand() * 90)
        : 160 + Math.floor(rand() * 280);
      notes.push({
        id: `n${i}`,
        createdAt: created,
        updatedAt: updated,
        text: pickSentences(rand, words, lead),
        refs: [r],
      });
    }
  }
  return notes;
}

const LINK_PICKS: [string, number, number, string, number, number, number][] = [
  ["Genesis", 3, 15, "Revelation", 22, 3, 42],
  ["Genesis", 50, 20, "Romans", 8, 28, 256],
  ["Jeremiah", 29, 11, "Romans", 8, 28, 257],
  ["Romans", 8, 28, "Ephesians", 1, 11, 258],
  ["Romans", 8, 28, "Philippians", 1, 6, 262],
  ["Isaiah", 46, 10, "Romans", 8, 28, 274],
  ["Romans", 8, 28, "James", 1, 2, 275],
  ["Romans", 8, 28, "Hebrews", 12, 11, 283],
  ["Psalms", 23, 6, "Romans", 8, 28, 294],
  ["Romans", 8, 28, "2 Corinthians", 4, 17, 308],
  ["Genesis", 22, 8, "John", 1, 29, 88],
  ["Exodus", 12, 13, "1 Corinthians", 5, 7, 92],
  ["Deuteronomy", 6, 5, "Matthew", 22, 37, 17],
  ["Psalms", 22, 1, "Matthew", 27, 46, 92],
  ["Psalms", 23, 1, "John", 10, 11, 103],
  ["Isaiah", 53, 5, "1 Peter", 2, 24, 92],
  ["Psalms", 110, 1, "Hebrews", 1, 13, 157],
  ["Isaiah", 40, 31, "2 Corinthians", 4, 16, 199],
  ["Romans", 8, 1, "John", 3, 18, 220],
  ["Ephesians", 2, 8, "Romans", 3, 24, 67],
  ["John", 1, 14, "Exodus", 40, 34, 339],
];

function sampleLinks(
  small: boolean,
  at: (d: number, h?: number) => number,
  rand: () => number,
  today: number,
): YearInReviewLink[] {
  const picks = small ? LINK_PICKS.slice(0, 6) : LINK_PICKS;
  const links: YearInReviewLink[] = picks.map(
    ([a, ac, av, b, bc, bv, d], i) => ({
      id: `l${i}`,
      a: ref(a, ac, av),
      b: ref(b, bc, bv),
      createdAt: at(Math.min(today, d)),
      source: i % 3 === 0 ? "inline" : "link",
    }),
  );
  if (small) return links;
  const weighted: [string, number][] = [
    ["Romans", 14],
    ["John", 8],
    ["Psalms", 7],
    ["Ephesians", 6],
    ["Genesis", 4],
    ["Isaiah", 4],
    ["Matthew", 4],
    ["Hebrews", 3],
    ["Philippians", 3],
    ["2 Corinthians", 2],
    ["Luke", 2],
    ["Acts", 1],
    ["Lamentations", 1],
    ["Proverbs", 1],
    ["1 John", 1],
    ["Mark", 2],
    ["Galatians", 2],
    ["Colossians", 1],
    ["James", 1],
    ["Deuteronomy", 1],
    ["Exodus", 1],
    ["Jeremiah", 1],
    ["Micah", 1],
  ];
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  const pick = () => {
    let r = rand() * total;
    for (const [k, w] of weighted) if ((r -= w) < 0) return k;
    return "Romans";
  };
  while (links.length < 87) {
    const a = pick();
    const b = pick();
    if (a === b) continue;
    const ca =
      1 + Math.floor(rand() * (BOOK_STATS[bookIndex(a)]?.chapters ?? 1));
    const cb =
      1 + Math.floor(rand() * (BOOK_STATS[bookIndex(b)]?.chapters ?? 1));
    links.push({
      id: `l${links.length}`,
      a: ref(a, ca, 1 + Math.floor(rand() * 12)),
      b: ref(b, cb, 1 + Math.floor(rand() * 12)),
      createdAt: at(Math.floor(rand() * today)),
      source: "link",
    });
  }
  return links;
}

function sampleHighlights(
  small: boolean,
  at: (d: number, h?: number) => number,
  rand: () => number,
  today: number,
  texts: Map<string, string>,
): YearInReviewHighlight[] {
  const rows = small
    ? SAMPLE_HIGHLIGHTS.filter((_, i) =>
        [4, 5, 7, 8, 13, 17, 19, 22, 27, 32, 34, 38, 41, 45, 50].includes(i),
      )
    : SAMPLE_HIGHLIGHTS;
  return rows.map(([book, chapter, verse, color, phrase], i) => {
    const key = verseKey(book, chapter, verse);
    let text = texts.get(key);
    if (text === undefined || !text.includes(phrase)) {
      // Outside the few full sample verses, the phrase stands in for the verse.
      text = text ?? phrase;
      if (!text.includes(phrase)) text = phrase;
      texts.set(key, text);
    }
    const start = text.indexOf(phrase);
    const day = small
      ? ([
          20, 48, 75, 110, 140, 170, 200, 230, 260, 290, 300, 310, 320, 330,
          335,
        ][i] ?? 100)
      : Math.floor(rand() * today);
    return {
      id: `h${i}`,
      book,
      chapter,
      verse,
      startOffset: start,
      endOffset: start + phrase.length,
      color,
      createdAt: at(Math.min(today, day)),
    };
  });
}

type SampleVerseSpec = [string, number, number, number];

const NAMED_VERSES: SampleVerseSpec[] = [
  ["Romans", 12, 1, 190],
  ["Romans", 12, 2, 203],
  ["Psalms", 119, 11, 21],
  ["Ephesians", 2, 8, 60],
  ["Romans", 8, 28, 125],
  ["John", 1, 14, 40],
  ["Isaiah", 40, 31, 206],
  ["2 Corinthians", 12, 9, 178],
  ["Philippians", 4, 7, 287],
  ["Romans", 8, 1, 223],
  ["Joshua", 1, 9, 250],
  ["Proverbs", 3, 5, 305],
];

function sampleMemory(
  small: boolean,
  year: number,
  rand: () => number,
  today: number,
  texts: Map<string, string>,
) {
  const hourPick = () => {
    const total = HOURS.reduce((s, x) => s + x, 0);
    let r = rand() * total;
    for (let h = 0; h < 24; h++) if ((r -= HOURS[h] ?? 0) < 0) return h;
    return 6;
  };
  const ts = (day: number) =>
    Date.UTC(year, 0, 1 + day, hourPick(), Math.floor(rand() * 60));
  const specs: SampleVerseSpec[] = small
    ? NAMED_VERSES.slice(0, 10)
    : [...NAMED_VERSES];
  if (!small) {
    const books = [
      "Psalms",
      "Romans",
      "Ephesians",
      "Isaiah",
      "John",
      "Philippians",
      "Matthew",
      "2 Corinthians",
      "Colossians",
      "Proverbs",
      "Hebrews",
      "Galatians",
    ];
    const seen = new Set(specs.map((s) => verseKey(s[0], s[1], s[2])));
    while (specs.length < 58) {
      const b = books[Math.floor(rand() * books.length)] ?? "Psalms";
      const c =
        1 + Math.floor(rand() * (BOOK_STATS[bookIndex(b)]?.chapters ?? 1));
      const v = 1 + Math.floor(rand() * 12);
      const k = verseKey(b, c, v);
      if (seen.has(k)) continue;
      seen.add(k);
      specs.push([b, c, v, 10 + Math.floor(rand() * (today - 14))]);
      // Filler verses have no sample text; stop words stand in for their length.
      texts.set(
        k,
        Array.from({ length: 12 + Math.floor(rand() * 30) }, () => "the").join(
          " ",
        ),
      );
    }
  }
  const verses: YearInReviewVerseMemory[] = specs.map(
    ([book, chapter, verse, d], i) => {
      const tries: YearInReviewTry[] = [];
      const start = Math.max(0, d - 3);
      for (let s = 0; s <= 3; s++) {
        tries.push({
          t: ts(start + Math.min(s, 2)),
          mode: "learn",
          stage: s,
          accuracy: s === 0 ? 100 : 80 + Math.floor(rand() * 20),
          durationMs: 30000 + Math.floor(rand() * 60000),
        });
      }
      let t = d;
      let gap = 2;
      const hard = i === 0;
      let lastGap = gap;
      let n = 0;
      while (t <= today) {
        const slip = hard ? n > 2 && n % 4 === 0 && n < 20 : rand() < 0.06;
        tries.push({
          t: ts(t),
          mode: "review",
          stage: 3,
          accuracy: slip
            ? 35 + Math.floor(rand() * 20)
            : 85 + Math.floor(rand() * 16),
          durationMs: 20000 + Math.floor(rand() * 40000),
        });
        lastGap = gap;
        t += gap;
        gap =
          slip || (hard && n < 24)
            ? Math.max(1, Math.round(gap * (hard ? 0.8 : 0.35))) || 1
            : Math.min(120, Math.round(gap * (1.3 + rand() * 0.3)));
        n++;
      }
      const status = lastGap >= 30 || gap >= 30 ? "mastered" : "reviewing";
      return {
        id: `v${i}`,
        ref: ref(book, chapter, verse),
        status,
        learnStage: 3,
        intervalDays: Math.max(lastGap, gap),
        lapses: 0,
        createdAt: ts(start),
        tries,
      };
    },
  );
  // Verses still on the way (they feed the ladder).
  const learning = small ? 3 : 18;
  for (let k = 0; k < learning; k++) {
    const d = today - 1 - Math.floor(rand() * 20);
    const stage = Math.floor(rand() * 4);
    const tries: YearInReviewTry[] = [];
    for (let s = 0; s <= stage; s++) {
      tries.push({
        t: ts(d + Math.min(s, 2)),
        mode: "learn",
        stage: s,
        accuracy: 70 + Math.floor(rand() * 30),
        durationMs: 40000,
      });
    }
    verses.push({
      id: `vl${k}`,
      ref: ref("Psalms", 90 + k, 1),
      status: "learning",
      learnStage: stage,
      intervalDays: 0,
      lapses: 0,
      createdAt: ts(d),
      tries,
    });
  }
  const passage = (
    id: string,
    name: string,
    pieces: [string, number, number, number][],
    day: number,
    status: YearInReviewPassage["status"],
  ): YearInReviewPassage => {
    const tries: YearInReviewPassage["tries"] = [];
    for (let k = 0; k < pieces.length + 3; k++) {
      tries.push({
        t: ts(day - 12 + k * 2),
        kind: k < pieces.length ? "frontier" : "rope",
        accuracy: 85,
        durationMs: 60000,
      });
    }
    for (let x = day; x <= today; x += 14)
      tries.push({ t: ts(x), kind: "review", accuracy: 92, durationMs: 90000 });
    return {
      id,
      name,
      status,
      pieces: pieces.map(([book, chapter, s, e]) => ({
        book,
        chapter,
        startVerse: s,
        endVerse: e,
      })),
      intervalDays: 21,
      createdAt: ts(day - 14),
      memorizedAt: ts(day),
      tries,
    };
  };
  const passages: YearInReviewPassage[] = small
    ? [
        passage(
          "p0",
          "Psalm 23",
          [
            ["Psalms", 23, 1, 2],
            ["Psalms", 23, 3, 3],
            ["Psalms", 23, 4, 4],
            ["Psalms", 23, 5, 6],
          ],
          104,
          "reviewing",
        ),
      ]
    : [
        passage(
          "p0",
          "Psalm 23",
          [
            ["Psalms", 23, 1, 2],
            ["Psalms", 23, 3, 3],
            ["Psalms", 23, 4, 4],
            ["Psalms", 23, 5, 5],
            ["Psalms", 23, 6, 6],
          ],
          104,
          "mastered",
        ),
        passage(
          "p1",
          "Lamentations 3:22–26",
          [
            ["Lamentations", 3, 22, 23],
            ["Lamentations", 3, 24, 24],
            ["Lamentations", 3, 25, 25],
            ["Lamentations", 3, 26, 26],
          ],
          302,
          "reviewing",
        ),
        passage(
          "p2",
          "Romans 12:1–2",
          [
            ["Romans", 12, 1, 1],
            ["Romans", 12, 2, 2],
          ],
          172,
          "reviewing",
        ),
      ];
  return { verses, passages };
}
