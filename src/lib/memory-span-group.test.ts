import { describe, expect, it } from "vitest";

import type { EsvVerse } from "../../shared/esv-api";
import type { VerseSpan } from "./hearted-verse-coverage";
import {
  groupChapterForHearting,
  MAX_GROUP_VERSES,
  verseEndsSentence,
} from "./memory-span-group";

function verse(
  number: number,
  text: string,
  extra?: Pick<EsvVerse, "heading" | "subheading">,
): EsvVerse {
  return { number, text, ...extra };
}

const ELEVEN = "one two three four five six seven eight nine ten eleven.";

function sequentialChapter(
  endVerse: number,
  textFor: (n: number) => EsvVerse,
): EsvVerse[] {
  return Array.from({ length: endVerse }, (_, i) => textFor(i + 1));
}

function refs(groups: VerseSpan[]) {
  return groups.map((g) => ({ start: g.startVerse, end: g.endVerse }));
}

describe("verseEndsSentence", () => {
  it("treats . ! ? as endings after trim and trailing quotes/brackets", () => {
    expect(verseEndsSentence("  Hello.  ")).toBe(true);
    expect(verseEndsSentence("Hello!")).toBe(true);
    expect(verseEndsSentence('He said, "Go."')).toBe(true);
    expect(verseEndsSentence("Go.”")).toBe(true);
    expect(verseEndsSentence("Go.)")).toBe(true);
    expect(verseEndsSentence("unfinished")).toBe(false);
    expect(verseEndsSentence("wait,")).toBe(false);
  });
});

describe("groupChapterForHearting", () => {
  it("merges short/partial verses, ends a group on a period, and starts a new group on a heading", () => {
    const verses: EsvVerse[] = [
      verse(1, "Now there was a man"),
      verse(2, "of the Pharisees."),
      verse(3, ELEVEN),
      verse(4, "Jesus answered him,"),
      verse(
        5,
        "Truly, truly, I say to you, unless one is born again he cannot see.",
      ),
      verse(6, "After this heading the unit is new.", {
        heading: "He Must Increase",
      }),
    ];

    const groups = groupChapterForHearting("John", 3, verses);
    expect(refs(groups)).toEqual([
      { start: 1, end: 2 },
      { start: 3, end: 3 },
      { start: 4, end: 5 },
      { start: 6, end: 6 },
    ]);
  });

  it("treats a paragraph \\n\\n as a hard break even without a period", () => {
    const verses: EsvVerse[] = [
      verse(1, "Blessed is the man who walks\n\n"),
      verse(2, "and on his law he meditates"),
    ];
    const groups = groupChapterForHearting("Psalms", 1, verses);
    expect(refs(groups)).toEqual([
      { start: 1, end: 1 },
      { start: 2, end: 2 },
    ]);
  });

  it("never proposes more than 4 verses or 60 words in a group", () => {
    const fiveOpen = sequentialChapter(5, (n) =>
      verse(n, "short open clause here"),
    );
    const verseCapped = groupChapterForHearting("John", 1, fiveOpen);
    expect(
      verseCapped.every(
        (g) => g.endVerse - g.startVerse + 1 <= MAX_GROUP_VERSES,
      ),
    ).toBe(true);
    expect(verseCapped.some((g) => g.endVerse - g.startVerse + 1 === 4)).toBe(
      true,
    );

    const twentyWords =
      "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty";
    const wordHeavy = sequentialChapter(4, (n) => verse(n, twentyWords));
    const wordCapped = groupChapterForHearting("John", 1, wordHeavy);
    // Three 20-word verses reach the 60-word cap.
    expect(refs(wordCapped)).toEqual([
      { start: 1, end: 3 },
      { start: 4, end: 4 },
    ]);
  });

  it("starts a new group on a subheading", () => {
    const verses: EsvVerse[] = [
      verse(1, "She speaks without ending"),
      verse(2, "He answers after the speaker label.", { subheading: "He" }),
    ];
    expect(refs(groupChapterForHearting("Song of Solomon", 1, verses))).toEqual(
      [
        { start: 1, end: 1 },
        { start: 2, end: 2 },
      ],
    );
  });
});
