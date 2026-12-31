import { describe, expect, it } from "vitest";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  createPassageTarget,
  getSelectedVersesForTarget,
} from "./focus-target";

function john(startVerse: number, endVerse = startVerse) {
  return { book: "John", chapter: 1, startVerse, endVerse };
}

const NOTE_ON_5_7: NoteWithRef = {
  noteId: "note-5-7" as Id<"notes">,
  content: "Note",
  tags: [],
  verseRef: john(5, 7),
  createdAt: 1,
};

describe("getSelectedVersesForTarget", () => {
  it("selects the one verse of a verse target", () => {
    expect(
      getSelectedVersesForTarget({ kind: "verse", verseNumber: 9 }, new Map()),
    ).toEqual(new Set([9]));
  });

  it("selects every verse the passage notes cover", () => {
    expect(
      getSelectedVersesForTarget(
        createPassageTarget(5, 5, 5),
        new Map([[5, [NOTE_ON_5_7]]]),
      ),
    ).toEqual(new Set([5, 6, 7]));
  });

  it("falls back to the target's span when the anchor has no notes yet", () => {
    expect(
      getSelectedVersesForTarget(createPassageTarget(3, 3, 5), new Map()),
    ).toEqual(new Set([3, 4, 5]));
  });
});
