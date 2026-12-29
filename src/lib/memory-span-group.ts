import type { EsvVerse } from "../../shared/esv-api";
import type { VerseSpan } from "@/lib/hearted-verse-coverage";
import { SHORT_VERSE_WORDS } from "@/lib/memory-scheduler";
import { countVerseWords } from "@/lib/verse-hint";

export const MAX_GROUP_VERSES = 4;
export const MAX_GROUP_WORDS = 60;

const TRAILING_QUOTES_BRACKETS = /["'“”‘’)\]]+$/u;
const SENTENCE_END = /[.!?]["'”’)]*$/u;

/** Trim; strip trailing quotes/brackets; then test a sentence terminator. */
export function verseEndsSentence(text: string): boolean {
  const stripped = text.trim().replace(TRAILING_QUOTES_BRACKETS, "");
  return SENTENCE_END.test(stripped);
}

/** Split a chapter into short groups of verses that read well together. */
export function groupChapterForHearting(
  book: string,
  chapter: number,
  verses: readonly EsvVerse[],
): VerseSpan[] {
  const groups: VerseSpan[] = [];
  let groupWords = 0;
  let previousText = "";

  for (const verse of [...verses].sort((a, b) => a.number - b.number)) {
    const group = groups.at(-1);
    const words = countVerseWords(verse.text);
    const canMerge =
      !verseEndsSentence(previousText) ||
      (groupWords <= SHORT_VERSE_WORDS && words <= SHORT_VERSE_WORDS);

    if (
      group &&
      canMerge &&
      // The ESV leaves some verse numbers out; a group never spans the gap.
      verse.number === group.endVerse + 1 &&
      !verse.heading &&
      !verse.subheading &&
      !previousText.includes("\n\n") &&
      verse.number - group.startVerse < MAX_GROUP_VERSES &&
      groupWords + words <= MAX_GROUP_WORDS
    ) {
      group.endVerse = verse.number;
      groupWords += words;
    } else {
      groups.push({
        book,
        chapter,
        startVerse: verse.number,
        endVerse: verse.number,
      });
      groupWords = words;
    }
    previousText = verse.text;
  }

  return groups;
}
