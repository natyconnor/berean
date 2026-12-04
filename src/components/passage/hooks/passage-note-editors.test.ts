import { describe, expect, it } from "vitest";

import type { Id } from "../../../../convex/_generated/dataModel";
import { EMPTY_NOTE_BODY } from "@/lib/note-inline-content";
import { newDraftClientKey, type PersistableDraft } from "@/lib/note-draft";
import type { VerseRef } from "@/lib/verse-ref-utils";

import {
  editorViews,
  NO_NOTE_EDITORS,
  passageNoteEditorsReducer,
  type EditorSlot,
  type PassageNoteEditors,
  type PassageNoteEditorsAction,
} from "./passage-note-editors";

const NOTE = "note_1" as Id<"notes">;
const SNAPSHOT = { body: "", tags: [] };

function ref(startVerse: number, endVerse = startVerse): VerseRef {
  return { book: "Psalms", chapter: 23, startVerse, endVerse };
}

function openNew(verses: VerseRef): PassageNoteEditorsAction {
  return { type: "openNew", ref: verses, verseRef: verses };
}

function editSlot(verses: VerseRef): Extract<EditorSlot, { kind: "edit" }> {
  return {
    kind: "edit",
    noteId: NOTE,
    verseRef: verses,
    originalVerseRef: verses,
    savedBaseline: { content: "Saved", tags: [], verseRef: verses },
  };
}

function run(...actions: PassageNoteEditorsAction[]): PassageNoteEditors {
  return actions.reduce(passageNoteEditorsReducer, NO_NOTE_EDITORS);
}

function draft(clientKey: string, verses: VerseRef): PersistableDraft {
  return {
    clientKey,
    body: EMPTY_NOTE_BODY,
    content: "Draft",
    tags: [],
    verseRef: verses,
    updatedAt: 1,
  };
}

describe("passageNoteEditorsReducer", () => {
  it("opens one new editor per span, keyed by the span", () => {
    const state = run(openNew(ref(1)), openNew(ref(1)), openNew(ref(2, 4)));
    expect([...state.editors.keys()]).toEqual(["new:1:1", "new:2:4"]);
    expect(state.editors.get("new:1:1")).toMatchObject({
      kind: "new",
      draftClientKey: newDraftClientKey("Psalms", 23, "new:1:1"),
    });
  });

  it("gives a new editor a suffixed key when a retargeted one holds its span's key", () => {
    const state = run(
      openNew(ref(1)),
      {
        type: "retarget",
        key: "new:1:1",
        nextRef: ref(1, 2),
        snapshot: SNAPSHOT,
      },
      openNew(ref(1)),
    );
    expect([...state.editors.keys()]).toEqual(["new:1:1", "new:1:1:2"]);
  });

  it("opens an edit editor dirty when its saved draft differs from the note", () => {
    const clean = run({
      type: "openEdit",
      slot: editSlot(ref(3)),
      dirty: false,
    });
    expect(clean.dirty.size).toBe(0);
    const dirty = run({
      type: "openEdit",
      slot: editSlot(ref(3)),
      dirty: true,
    });
    expect([...dirty.dirty]).toEqual([`edit:${NOTE}`]);
  });

  it.each([
    ["a passage group moving in place", ref(2, 4), ref(2, 5), true],
    ["a verse becoming a passage", ref(2), ref(2, 5), false],
  ] as const)("retargets %s", (_, from, to, inPlace) => {
    const state = run(openNew(from), {
      type: "retarget",
      key: `new:${from.startVerse}:${from.endVerse}`,
      nextRef: to,
      snapshot: SNAPSHOT,
    });
    expect(state.retargetingKey).toBe(
      `new:${from.startVerse}:${from.endVerse}`,
    );
    expect(state.inPlaceRetarget).toBe(inPlace);
    expect([...state.editors.values()][0]?.verseRef).toEqual(to);
  });

  it("ignores a retarget onto the same span", () => {
    const opened = run(openNew(ref(2)));
    expect(
      passageNoteEditorsReducer(opened, {
        type: "retarget",
        key: "new:2:2",
        nextRef: ref(2),
        snapshot: SNAPSHOT,
      }),
    ).toBe(opened);
  });

  it("removes editors with their dirty flag and any retarget on them", () => {
    const state = run(
      openNew(ref(1)),
      openNew(ref(2)),
      { type: "setDirty", key: "new:1:1", dirty: true },
      {
        type: "retarget",
        key: "new:1:1",
        nextRef: ref(1, 3),
        snapshot: SNAPSHOT,
      },
      { type: "remove", keys: ["new:1:1"] },
    );
    expect([...state.editors.keys()]).toEqual(["new:2:2"]);
    expect(state.dirty.size).toBe(0);
    expect(state.retargetingKey).toBeNull();
    expect(state.inPlaceRetarget).toBe(false);
  });

  describe("click-away (keepDirty)", () => {
    it("closes everything when nothing is dirty", () => {
      expect(run(openNew(ref(1)), { type: "keepDirty" })).toBe(NO_NOTE_EDITORS);
    });

    it.each([
      ["a dirty editor", "new:1:1", "new:1:1"],
      ["a clean editor", "new:2:2", null],
    ] as const)(
      "keeps dirty editors, and a retarget on %s",
      (_, retargeted, keptRetarget) => {
        const state = run(
          openNew(ref(1)),
          openNew(ref(2)),
          { type: "setDirty", key: "new:1:1", dirty: true },
          {
            type: "retarget",
            key: retargeted,
            nextRef: ref(1, 3),
            snapshot: SNAPSHOT,
          },
          { type: "keepDirty" },
        );
        expect([...state.editors.keys()]).toEqual(["new:1:1"]);
        expect(state.retargetingKey).toBe(keptRetarget);
      },
    );
  });

  it("keeps the editors on the Focus mode target and any dirty one", () => {
    const state = run(
      openNew(ref(1)),
      openNew(ref(2)),
      openNew(ref(3, 5)),
      { type: "setDirty", key: "new:2:2", dirty: true },
      {
        type: "focusOn",
        target: { kind: "passage", anchorVerse: 3, startVerse: 3, endVerse: 5 },
      },
    );
    expect([...state.editors.keys()]).toEqual(["new:2:2", "new:3:5"]);
    expect([...state.dirty]).toEqual(["new:2:2"]);
  });

  it("reopens saved drafts, replacing the editors when the chapter changed", () => {
    const saved = draft(newDraftClientKey("Psalms", 23, "new:4:4"), ref(4));
    const ignored = draft("not-a-new-draft-key", ref(6));
    const merged = run(openNew(ref(1)), {
      type: "hydrate",
      drafts: [saved, ignored],
      replace: false,
    });
    expect([...merged.editors.keys()]).toEqual(["new:1:1", "new:4:4"]);
    expect(merged.editors.get("new:4:4")).toMatchObject({
      autoFocus: false,
      draftClientKey: saved.clientKey,
      snapshot: { body: "Draft" },
    });

    const replaced = run(openNew(ref(1)), {
      type: "hydrate",
      drafts: [saved],
      replace: true,
    });
    expect([...replaced.editors.keys()]).toEqual(["new:4:4"]);
  });
});

describe("editorViews", () => {
  it("groups editors by anchor and lists the verses they cover", () => {
    const state = run(
      openNew(ref(1)),
      openNew(ref(3, 5)),
      { type: "openEdit", slot: editSlot(ref(3, 4)), dirty: false },
      {
        type: "retarget",
        key: `edit:${NOTE}`,
        nextRef: ref(3, 6),
        snapshot: SNAPSHOT,
      },
    );
    const views = editorViews(state.editors);
    expect([...views.newDraftsByAnchor.keys()]).toEqual([1, 3]);
    expect(views.editComposersByAnchor.get(3)?.[0]?.editorKey).toBe(
      `edit:${NOTE}`,
    );
    expect([...views.editingNoteIds]).toEqual([NOTE]);
    expect(views.savedEditOverrides.get(NOTE)?.rangeDirty).toBe(true);
    expect([...views.draftCoveredVerses].sort()).toEqual([1, 3, 4, 5, 6]);
    expect([...views.passageDraftVerses].sort()).toEqual([3, 4, 5, 6]);
  });
});
