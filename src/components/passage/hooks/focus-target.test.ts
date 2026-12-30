import { describe, expect, it } from "vitest";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  createPassageTarget,
  createVerseTarget,
  targetToFocus,
} from "./focus-target";
import type { EditorSlot } from "./passage-note-editors";

function john(startVerse: number, endVerse = startVerse) {
  return { book: "John", chapter: 1, startVerse, endVerse };
}

function editorOn(startVerse: number, endVerse?: number): EditorSlot {
  const verseRef = john(startVerse, endVerse);
  return {
    kind: "new",
    editorKey: `new:${verseRef.startVerse}:${verseRef.endVerse}`,
    verseRef,
  };
}

const NOTE_ON_5_7: NoteWithRef = {
  noteId: "note-5-7" as Id<"notes">,
  content: "Note",
  tags: [],
  verseRef: john(5, 7),
  createdAt: 1,
};

const NOTHING_OPEN: Parameters<typeof targetToFocus>[0] = {
  activeEditor: undefined,
  selection: null,
  lastActiveTarget: null,
  openEditors: new Map(),
  openVerseKeys: new Set(),
  openPassageKeys: new Set(),
  verseToPassageAnchor: new Map([5, 6, 7].map((verse) => [verse, 5])),
  passageNotesByAnchor: new Map([[5, [NOTE_ON_5_7]]]),
};

describe("targetToFocus", () => {
  it("prefers the editor being typed in, then the selection, then the last touched", () => {
    const open = {
      ...NOTHING_OPEN,
      activeEditor: editorOn(12),
      selection: { startVerse: 2, endVerse: 3 },
      lastActiveTarget: createVerseTarget(9),
      openVerseKeys: new Set([1, 9]),
    };
    expect(targetToFocus(open)).toEqual(createVerseTarget(12));
    expect(targetToFocus({ ...open, activeEditor: undefined })).toEqual(
      createPassageTarget(2, 2, 3),
    );
    expect(
      targetToFocus({ ...open, activeEditor: undefined, selection: null }),
    ).toEqual(createVerseTarget(9));
  });

  it("keeps the last touched verse when only its editor is open", () => {
    expect(
      targetToFocus({
        ...NOTHING_OPEN,
        lastActiveTarget: createVerseTarget(9),
        openEditors: new Map([["new:9:9", editorOn(9)]]),
        openVerseKeys: new Set([1]),
      }),
    ).toEqual(createVerseTarget(9));
  });

  it("falls back to the first thing open when the last touched has closed", () => {
    const open = {
      ...NOTHING_OPEN,
      lastActiveTarget: createVerseTarget(2),
      openEditors: new Map([["new:12:12", editorOn(12)]]),
      openVerseKeys: new Set([9]),
    };
    expect(targetToFocus(open)).toEqual(createVerseTarget(9));
    expect(targetToFocus({ ...open, openPassageKeys: new Set([5]) })).toEqual(
      createPassageTarget(5, 5, 7),
    );
  });

  it("is nothing when nothing is open", () => {
    expect(targetToFocus(NOTHING_OPEN)).toBeNull();
  });
});
