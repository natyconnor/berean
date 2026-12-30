import { describe, expect, it } from "vitest";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import { esvVerse, sequentialVerses } from "@/test/fixtures";
import type { Id } from "../../../convex/_generated/dataModel";
import type { EsvVerse } from "../../../shared/esv-api";
import { buildVerseItems } from "./passage-verse-items";

function note(startVerse: number, endVerse = startVerse): NoteWithRef {
  return {
    noteId: `note-${startVerse}-${endVerse}` as Id<"notes">,
    content: "",
    tags: [],
    verseRef: { book: "Romans", chapter: 8, startVerse, endVerse },
    createdAt: 0,
  };
}

const FIVE_VERSES = sequentialVerses(5, (number) =>
  esvVerse(number, `Verse ${number}`),
);

function build(input: Partial<Parameters<typeof buildVerseItems>[0]>) {
  return buildVerseItems({
    verses: FIVE_VERSES,
    blocks: [],
    singleVerseNotes: new Map(),
    passageNotesByAnchor: new Map(),
    openPassageKeys: new Set(),
    editingNoteIds: new Set(),
    showSectionHeaders: true,
    ...input,
  });
}

describe("buildVerseItems", () => {
  it("makes one row per verse, with the notes that start on it", () => {
    const verseNote = note(2);
    const passageNote = note(2, 4);
    const items = build({
      singleVerseNotes: new Map([[2, [verseNote]]]),
      passageNotesByAnchor: new Map([[2, [passageNote]]]),
    });

    expect(items.map((item) => item.kind)).toEqual(Array(5).fill("single"));
    expect(items[1]).toMatchObject({
      verseNumber: 2,
      singleNotes: [verseNote],
      passageNotes: [passageNote],
    });
    expect(items[2]).toMatchObject({ singleNotes: [], passageNotes: [] });
  });

  it("draws an open block once, in place of its verses", () => {
    const opened = note(2, 4);
    const closed = note(3, 4);
    const verseNote = note(3);
    const items = build({
      blocks: [{ anchorVerse: 2, startVerse: 2, endVerse: 4 }],
      singleVerseNotes: new Map([[3, [verseNote]]]),
      passageNotesByAnchor: new Map([
        [2, [opened]],
        [3, [closed]],
      ]),
      openPassageKeys: new Set([2]),
    });

    expect(
      items.map((item) =>
        item.kind === "single"
          ? item.verseNumber
          : item.verses.map((verse) => verse.verseNumber),
      ),
    ).toEqual([1, [2, 3, 4], 5]);
    expect(items[1]).toMatchObject({
      anchorVerse: 2,
      passageNotes: [opened],
      closedPassageGroups: [{ anchorVerse: 3, notes: [closed] }],
      singleNotesByVerse: new Map([[3, [verseNote]]]),
    });
  });

  it("gives a block the first heading and subheading inside it", () => {
    const verses = sequentialVerses(3, (number) =>
      esvVerse(
        number,
        `Verse ${number}`,
        number === 2 ? { heading: "Heading", subheading: "Beth" } : undefined,
      ),
    );
    const blocks = [{ anchorVerse: 1, startVerse: 1, endVerse: 3 }];

    expect(build({ verses, blocks })[0]).toMatchObject({
      heading: "Heading",
      subheading: "Beth",
    });
    expect(
      build({ verses, blocks, showSectionHeaders: false })[0],
    ).toMatchObject({ heading: undefined, subheading: "Beth" });
  });

  it("hides section headings but keeps subheadings when headers are off", () => {
    const section = { text: "Section", offset: 3, variant: "section" as const };
    const sub = { text: "He", offset: 8, variant: "sub" as const };
    const verses: EsvVerse[] = [
      {
        number: 1,
        text: "Verse 1",
        heading: "Heading",
        subheading: "Aleph",
        midHeadings: [section, sub],
      },
      { number: 2, text: "Verse 2", midHeadings: [section] },
    ];

    expect(build({ verses })).toMatchObject([
      { heading: "Heading", subheading: "Aleph", midHeadings: [section, sub] },
      { midHeadings: [section] },
    ]);
    expect(build({ verses, showSectionHeaders: false })).toMatchObject([
      { heading: undefined, subheading: "Aleph", midHeadings: [sub] },
      { midHeadings: undefined },
    ]);
  });
});
