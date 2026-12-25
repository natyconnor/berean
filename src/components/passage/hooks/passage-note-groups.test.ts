import { describe, expect, it } from "vitest";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { Id } from "../../../../convex/_generated/dataModel";

import type { EditorSlot } from "./passage-note-editors";
import {
  expandedPassageBlocks,
  noteGroupsInRange,
  noteGroupsToExpand,
  passageNotesInBlock,
  withVerseOpen,
} from "./passage-note-groups";

type Span = [startVerse: number, endVerse: number];

function spanOf(label: string): Span {
  const [startVerse, endVerse = startVerse] = label.split("-").map(Number);
  return [startVerse, endVerse];
}

function verseRef([startVerse, endVerse]: Span): VerseRef {
  return { book: "Romans", chapter: 8, startVerse, endVerse };
}

function noteId(label: string): Id<"notes"> {
  return `note-${label}` as Id<"notes">;
}

/** Notes keyed by first verse, from labels such as `"1-5"` or `"4"`. */
function byAnchor(labels: string[]): Map<number, NoteWithRef[]> {
  const map = new Map<number, NoteWithRef[]>();
  for (const label of labels) {
    const span = spanOf(label);
    const note: NoteWithRef = {
      noteId: noteId(label),
      content: "",
      tags: [],
      verseRef: verseRef(span),
      createdAt: 0,
    };
    map.set(span[0], [...(map.get(span[0]) ?? []), note]);
  }
  return map;
}

function newEditor(label: string): EditorSlot {
  return {
    kind: "new",
    editorKey: `new:${label}`,
    verseRef: verseRef(spanOf(label)),
  };
}

function editEditor(original: string, current: string): EditorSlot {
  const originalRef = verseRef(spanOf(original));
  return {
    kind: "edit",
    noteId: noteId(original),
    verseRef: verseRef(spanOf(current)),
    originalVerseRef: originalRef,
    savedBaseline: { content: "", tags: [], verseRef: originalRef },
  };
}

function blocks(
  labels: string[],
  openAnchors: number[],
  editors: EditorSlot[] = [],
): string[] {
  const editing = new Set(
    editors.flatMap((slot) => (slot.kind === "edit" ? [slot.noteId] : [])),
  );
  return expandedPassageBlocks(
    openAnchors,
    byAnchor(labels),
    editors,
    editing,
  ).map((block) => {
    expect(block.anchorVerse).toBe(block.startVerse);
    return `${block.startVerse}-${block.endVerse}`;
  });
}

describe("expandedPassageBlocks", () => {
  it("covers only the open groups", () => {
    expect(blocks(["1-5", "3-8"], [3])).toEqual(["3-8"]);
    expect(blocks(["1-5", "3-8"], [])).toEqual([]);
    expect(blocks(["1-4", "5-8"], [5, 1])).toEqual(["1-4", "5-8"]);
  });

  it("merges a draft with the open groups it overlaps", () => {
    expect(
      blocks(["1-4", "7-10"], [1, 7], [newEditor("4-7"), newEditor("12")]),
    ).toEqual(["1-10"]);
  });

  it("joins drafts that overlap, nest or chain", () => {
    expect(blocks([], [], [newEditor("3-8"), newEditor("1-5")])).toEqual([
      "1-8",
    ]);
    expect(blocks([], [], [newEditor("2-9"), newEditor("4-6")])).toEqual([
      "2-9",
    ]);
    expect(
      blocks([], [], [newEditor("1-4"), newEditor("3-7"), newEditor("6-10")]),
    ).toEqual(["1-10"]);
  });

  it("grows a group to a wider draft on the same first verse", () => {
    expect(blocks(["1-3"], [1], [newEditor("1-6")])).toEqual(["1-6"]);
  });

  it("places a note being edited at its editor's range", () => {
    expect(blocks(["1-5", "3-8"], [1, 3], [editEditor("3-8", "7-9")])).toEqual([
      "1-5",
      "7-9",
    ]);
  });
});

describe("passageNotesInBlock", () => {
  const notes = byAnchor(["1-9", "3-8", "5-6", "9-12"]);
  const block = { startVerse: 1, endVerse: 9 };

  function inBlock(open: number[], editing: string[] = []) {
    const { shown, closed } = passageNotesInBlock(
      block,
      notes,
      new Set(open),
      new Set(editing.map(noteId)),
    );
    return {
      shown: shown.map((note) => note.noteId),
      closed: closed.map((group) => group.anchorVerse),
    };
  }

  it("shows the open group and lists the others that start in the block", () => {
    expect(inBlock([1])).toEqual({ shown: ["note-1-9"], closed: [3, 5, 9] });
  });

  it("shows a group with a note being edited", () => {
    expect(inBlock([1], ["5-6"])).toEqual({
      shown: ["note-1-9", "note-5-6"],
      closed: [3, 9],
    });
  });
});

describe("noteGroupsToExpand", () => {
  it.each<[string, string[], number[]]>([
    ["partial overlap", ["3-8", "1-5"], [1]],
    ["one range inside another", ["2-9", "4-6"], [2]],
    ["a chain of three", ["1-4", "3-7", "6-10"], [1, 6]],
    ["one shared verse", ["1-4", "4-6"], [1]],
    ["ranges that only touch", ["1-4", "5-8"], [1, 5]],
  ])("picks passages from the top: %s", (_name, passages, anchors) => {
    expect(noteGroupsToExpand(new Map(), byAnchor(passages))).toEqual({
      verses: [],
      anchors,
    });
  });

  it("opens verse notes instead of a passage around them", () => {
    expect(
      noteGroupsToExpand(
        byAnchor(["4", "12"]),
        byAnchor(["1-5", "3-8", "5-9"]),
      ),
    ).toEqual({ verses: [4, 12], anchors: [5] });
  });

  it("keeps to the span", () => {
    expect(
      noteGroupsToExpand(byAnchor(["1", "12"]), byAnchor(["2-5", "6-9"]), {
        startVerse: 7,
        endVerse: 12,
      }),
    ).toEqual({ verses: [12], anchors: [6] });
  });
});

describe("noteGroupsInRange", () => {
  const passages = byAnchor(["1-5", "3-8", "10-12"]);

  it("opens the passage with a note on exactly that span", () => {
    expect(
      noteGroupsInRange({ startVerse: 3, endVerse: 8 }, new Map(), passages),
    ).toEqual({ verses: [], anchors: [3] });
  });

  it("opens passages that don't overlap when none match exactly", () => {
    expect(
      noteGroupsInRange({ startVerse: 4, endVerse: 11 }, new Map(), passages),
    ).toEqual({ verses: [], anchors: [1, 10] });
  });

  it("leaves verse notes inside an opened passage as pills", () => {
    expect(
      noteGroupsInRange(
        { startVerse: 3, endVerse: 9 },
        byAnchor(["4", "9"]),
        passages,
      ),
    ).toEqual({ verses: [9], anchors: [1] });
  });

  it("opens only the verse notes for a hit on that verse", () => {
    expect(
      noteGroupsInRange(
        { startVerse: 4, endVerse: 4 },
        byAnchor(["4"]),
        passages,
      ),
    ).toEqual({ verses: [4], anchors: [] });
  });
});

describe("withVerseOpen", () => {
  it("replaces the verse open in the same passage", () => {
    const open = new Set([2, 12]);
    const block = { startVerse: 1, endVerse: 5 };
    expect([...withVerseOpen(open, 4, block)]).toEqual([12, 4]);
    expect([...withVerseOpen(open, 4, undefined)]).toEqual([2, 12, 4]);
  });
});
