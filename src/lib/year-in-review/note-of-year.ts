import { countWords, ownNoteText } from "./notes";
import { containsWord, sentences } from "./words";

/**
 * Note of the year: the notes someone put the most of themselves into,
 * each with a short excerpt worth reading on its own.
 *
 * A note scores on how much they wrote, whether they came back to it on a
 * later day, whether it's on their verse of the year or most-noted
 * chapter, and whether it reads as their own reflection (first person,
 * words like "realized" or "reminds me", talk of God) rather than an
 * outline, a list or a string of questions. The excerpt is the best run of
 * one to three sentences, 12–60 words, scored the same way.
 */

export type NoteOfYearInput = {
  id: string;
  text: string;
  createdAt: number;
  updatedAt: number;
  /** Chapter keys ("Book|n") the note is anchored in. */
  chapters: string[];
  /** On the verse of the year. */
  onVerse: boolean;
  /** In the most-noted chapter. */
  onHome: boolean;
  /** Edited on a later day than it was written. */
  revisited: boolean;
};

export type NoteOfYear = {
  noteId: string;
  excerpt: string;
  /** The excerpt starts after, or stops before, the note's own text. */
  cutBefore: boolean;
  cutAfter: boolean;
  /** Words of the note's own writing (quoted verses left out). */
  words: number;
  score: number;
  /** Plain reasons for the notes panel. */
  reasons: string[];
  createdAt: number;
  updatedAt: number;
};

/** Notes shorter than this (own words) aren't considered. */
export const MIN_NOTE_WORDS = 20;

const FIRST_PERSON =
  /\b(i|i['’]m|i['’]ve|i['’]ll|i['’]d|me|my|myself|mine|we|us|our)\b/gi;
const INSIGHT =
  /\b(realiz\w*|learn\w*|notic\w*|struck|convict\w*|remind\w*|understand\w*|understood|taught|teach\w*|showed|shows me|see now|never (?:seen|noticed|thought)|finally|pray\w*|thank\w*|trust\w*|surrender\w*|struggl\w*|comfort\w*|hope\w*|grateful|need to|want to|have to|should|keep coming back)\b/gi;
const GOD =
  /\b(god|lord|jesus|christ|spirit|father|grace|gospel|mercy|faith\w*)\b/gi;

const hits = (re: RegExp, s: string) => s.match(re)?.length ?? 0;

/** How much a stretch of writing sounds like personal reflection. */
function voice(text: string, word: string | null): number {
  let s = 0;
  s += Math.min(2, hits(FIRST_PERSON, text) * 0.4);
  s += Math.min(2, hits(INSIGHT, text) * 0.6);
  s += Math.min(1, hits(GOD, text) * 0.25);
  if (word && containsWord(text, word)) s += 0.5;
  return s;
}

/** Lines that look like an outline or list rather than prose. */
function listShare(text: string): number {
  const lines = ownNoteText(text)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 3) return 0;
  const listy = lines.filter((l) => /^([-*•]|\d+[.)])\s/.test(l)).length;
  return listy / lines.length;
}

type Excerpt = Pick<NoteOfYear, "excerpt" | "cutBefore" | "cutAfter"> & {
  score: number;
};

/** The best run of 1–3 sentences, 12–60 words, from a note. */
export function bestExcerpt(text: string, word: string | null): Excerpt | null {
  const ss = sentences(text);
  if (ss.length === 0) return null;
  let best: Excerpt | null = null;
  for (let i = 0; i < ss.length; i++) {
    for (let n = 1; n <= 3 && i + n <= ss.length; n++) {
      const run = ss.slice(i, i + n);
      const t = run.join(" ");
      const w = countWords(t);
      if (w < 12 || w > 60) continue;
      const questions = run.filter((s) => s.trim().endsWith("?")).length;
      // Sentences with no reflection in them are padding in a longer run.
      const flat = n > 1 ? run.filter((s) => voice(s, word) === 0).length : 0;
      // Around 25–45 words reads best on the card.
      const fit = 1 - Math.min(1, Math.abs(w - 35) / 35);
      const score =
        voice(t, word) +
        fit * 1.5 -
        questions * 0.75 -
        flat * 0.6 -
        (n - 1) * 0.15;
      if (!best || score > best.score)
        best = {
          excerpt: t,
          cutBefore: i > 0,
          cutAfter: i + n < ss.length,
          score,
        };
    }
  }
  if (best) return best;
  // Every sentence is too long or too short: open with the first one,
  // trimmed to 45 words.
  const first = ss[0] ?? "";
  const words = first.split(/\s+/);
  const long = words.length > 45;
  return {
    excerpt: long
      ? words
          .slice(0, 45)
          .join(" ")
          .replace(/[,;:]$/, "")
      : first,
    cutBefore: false,
    cutAfter: long || ss.length > 1,
    score: voice(first, word),
  };
}

/**
 * Up to `max` notes of the year, best first. A note from a chapter that's
 * already picked only gets in when there aren't enough others.
 */
export function pickNotesOfYear(
  notes: readonly NoteOfYearInput[],
  word: string | null,
  max = 3,
): NoteOfYear[] {
  const scored: Scored[] = [];
  for (const note of notes) {
    const own = ownNoteText(note.text);
    const words = countWords(own);
    if (words < MIN_NOTE_WORDS) continue;
    const ex = bestExcerpt(note.text, word);
    if (!ex) continue;
    const reasons: string[] = [`${words} words of your own`];
    // 20 words → 1, 40 → 2, 80+ → 3.
    let score = Math.min(3, Math.log2(words / MIN_NOTE_WORDS) + 1);
    if (note.revisited) {
      score += 1.5;
      reasons.push("you came back and edited it");
    }
    if (note.onVerse) {
      score += 2;
      reasons.push("on your verse of the year");
    } else if (note.onHome) {
      score += 1.5;
      reasons.push("in your most-noted chapter");
    }
    const v = voice(own, word);
    score += v;
    if (v >= 2) reasons.push("written in your own voice");
    const ss = sentences(note.text);
    const avg = ss.length ? words / ss.length : 0;
    if (avg < 6) {
      score -= 1;
      reasons.push("reads like an outline");
    }
    if (listShare(note.text) > 0.5) {
      score -= 1;
      reasons.push("mostly a list");
    }
    const questions = ss.filter((s) => s.trim().endsWith("?")).length;
    if (ss.length && questions / ss.length > 0.5) {
      score -= 1;
      reasons.push("mostly questions");
    }
    score += ex.score * 0.5;
    scored.push({
      note: {
        noteId: note.id,
        excerpt: ex.excerpt,
        cutBefore: ex.cutBefore,
        cutAfter: ex.cutAfter,
        words,
        score: Math.round(score * 100) / 100,
        reasons,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      },
      chapters: note.chapters,
      lines: new Set(sentences(ex.excerpt)),
    });
  }
  scored.sort(
    (a, b) =>
      b.note.score - a.note.score || a.note.createdAt - b.note.createdAt,
  );
  // Two passes: first one note per chapter, then fill from what's left.
  // Never two excerpts that share a sentence (copied or repeated writing).
  const out: Scored[] = [];
  const usedChapters = new Set<string>();
  const usedLines = new Set<string>();
  const take = (c: Scored) => {
    out.push(c);
    c.chapters.forEach((k) => usedChapters.add(k));
    c.lines.forEach((s) => usedLines.add(s));
  };
  const repeats = (c: Scored) => [...c.lines].some((s) => usedLines.has(s));
  for (const c of scored) {
    if (out.length >= max) break;
    if (c.chapters.some((k) => usedChapters.has(k)) || repeats(c)) continue;
    take(c);
  }
  for (const c of scored) {
    if (out.length >= max) break;
    if (!out.includes(c) && !repeats(c)) take(c);
  }
  return out.map((c) => c.note).sort((a, b) => b.score - a.score);
}

type Scored = { note: NoteOfYear; chapters: string[]; lines: Set<string> };
