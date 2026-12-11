import { countWords, ownNoteText } from "./notes";

/**
 * Word of the year and "A line you wrote". Each note, highlight or memorized
 * verse counts a word once, however many times the word appears in it, so one
 * long note can't win alone. Common words are skipped and plurals merged.
 */

const STOP_WORDS = new Set(
  (
    "a about above after again against all also am an and any anything are as at " +
    "be because been before being below between both but by can could did do does " +
    "doing done down during each end even every ever far few first for from further " +
    "get gets go goes going got had has have having he her here hers herself him " +
    "himself his how i if in into is it its itself just know let like made make " +
    "many may me might more most much must my myself never no nor not now o oh of " +
    "off on once one only or other our ours ourselves out over own really said same " +
    "say says see shall she should so some still such than that the their theirs " +
    "them themselves then there therefore these they thing things think this those " +
    "through thus to too under until up upon us very was way we well were what when " +
    "where which while who whom whose why will with within without would yet you " +
    "your yours yourself yourselves unto thee thou thy thine ye hath doth come came " +
    "lord god christ jesus verse verses chapter today really also something " +
    "it's i'm don't can't isn't that's he's we're you're"
  ).split(/\s+/),
);

const IRREGULAR: Record<string, string> = {
  mercies: "mercy",
  loved: "love",
  loves: "love",
  loving: "love",
  renewal: "renew",
  renewed: "renew",
  lives: "life",
  children: "child",
  hearts: "heart",
  promises: "promise",
  believed: "believe",
  believes: "believe",
  hoped: "hope",
  hopes: "hope",
  trusted: "trust",
  trusts: "trust",
  feared: "fear",
  fears: "fear",
  graces: "grace",
};

function rawWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z'\s-]/g, " ")
    .split(/[\s-]+/)
    .map((w) => w.replace(/^'+|'+$/g, "").replace(/'s$/, ""))
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

/** Merge plurals: `faiths`→`faith`, `glories`→`glory` (when that form exists). */
function normalize(word: string, known: ReadonlySet<string>): string {
  const irregular = IRREGULAR[word];
  if (irregular) return irregular;
  if (word.endsWith("ies") && known.has(`${word.slice(0, -3)}y`)) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith("es") && known.has(word.slice(0, -2)))
    return word.slice(0, -2);
  if (
    word.endsWith("s") &&
    !word.endsWith("ss") &&
    known.has(word.slice(0, -1))
  ) {
    return word.slice(0, -1);
  }
  return word;
}

/** Distinct normalized words in one item. */
export function wordSet(text: string, known: ReadonlySet<string>): Set<string> {
  return new Set(rawWords(text).map((w) => normalize(w, known)));
}

export type WordSource = "notes" | "highlights" | "verses";
export type WordItem = { id: string; source: WordSource; text: string };

export type WordOfYear = {
  word: string;
  /** Items containing it, per source. */
  counts: Record<WordSource, number>;
  sources: number;
  total: number;
  /** Item ids that contain it, per source. */
  items: Record<WordSource, string[]>;
  runnerUp: string | null;
};

/**
 * The word found in the most items that appears in at least two of notes,
 * highlights and memorized verses. Ties go to more sources, then A–Z.
 */
export function findWordOfYear(items: readonly WordItem[]): WordOfYear | null {
  const known = new Set<string>();
  for (const item of items) for (const w of rawWords(item.text)) known.add(w);
  const table = new Map<string, WordOfYear>();
  for (const item of items) {
    const text = item.source === "notes" ? ownNoteText(item.text) : item.text;
    for (const w of wordSet(text, known)) {
      let row = table.get(w);
      if (!row) {
        row = {
          word: w,
          counts: { notes: 0, highlights: 0, verses: 0 },
          sources: 0,
          total: 0,
          items: { notes: [], highlights: [], verses: [] },
          runnerUp: null,
        };
        table.set(w, row);
      }
      row.counts[item.source] += 1;
      row.items[item.source].push(item.id);
      row.total += 1;
    }
  }
  // Each source weighs the same: a word's score is the share of notes it's in,
  // plus the share of highlights, plus the share of memorized verses. Without
  // this, a year of long notes would always pick a note word.
  const sizes = { notes: 0, highlights: 0, verses: 0 };
  for (const item of items) sizes[item.source] += 1;
  const SOURCES = ["notes", "highlights", "verses"] as const;
  const score = (r: WordOfYear) =>
    SOURCES.reduce((s, k) => s + (sizes[k] ? r.counts[k] / sizes[k] : 0), 0);
  const ranked = [...table.values()]
    .map((r) => ({
      ...r,
      sources: SOURCES.filter((s) => r.counts[s] > 0).length,
    }))
    .filter((r) => r.sources >= 2 && r.total >= 3)
    .sort(
      (a, b) =>
        score(b) - score(a) ||
        b.sources - a.sources ||
        a.word.localeCompare(b.word),
    );
  const top = ranked[0];
  if (!top) return null;
  return { ...top, runnerUp: ranked[1]?.word ?? null };
}

/** Does `text` contain `word` (after the same normalizing)? */
export function containsWord(text: string, word: string): boolean {
  const known = new Set(rawWords(text));
  known.add(word);
  return wordSet(text, known).has(word);
}

export type LineCandidate = {
  noteId: string;
  sentence: string;
  words: number;
  onFocus: boolean;
  revisited: boolean;
  createdAt: number;
  updatedAt: number;
};

/** Sentences of a note's own writing. */
export function sentences(text: string): string[] {
  return ownNoteText(text)
    .replace(/\s*\n+\s*/g, "\n")
    .split(/(?<=[.!?”"])\s+(?=[A-Z“"'])|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Up to `max` sentences (8–40 words) containing the word, at most one per
 * note. Ranked: on the verse of the year or home chapter first, then notes
 * edited on a later day, then longer sentences.
 */
export function pickLines(
  notes: readonly {
    id: string;
    text: string;
    createdAt: number;
    updatedAt: number;
    onFocus: boolean;
    revisited: boolean;
  }[],
  word: string,
  max = 3,
): LineCandidate[] {
  const out: LineCandidate[] = [];
  const seen = new Set<string>();
  for (const note of notes) {
    let best: LineCandidate | null = null;
    for (const s of sentences(note.text)) {
      const words = countWords(s);
      if (words < 8 || words > 40 || seen.has(s) || !containsWord(s, word)) {
        continue;
      }
      if (!best || words > best.words) {
        best = {
          noteId: note.id,
          sentence: s,
          words,
          onFocus: note.onFocus,
          revisited: note.revisited,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        };
      }
    }
    if (best) {
      seen.add(best.sentence);
      out.push(best);
    }
  }
  out.sort(
    (a, b) =>
      Number(b.onFocus) - Number(a.onFocus) ||
      Number(b.revisited) - Number(a.revisited) ||
      b.words - a.words ||
      a.createdAt - b.createdAt,
  );
  return out.slice(0, max);
}
