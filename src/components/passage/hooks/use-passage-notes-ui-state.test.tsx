import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  applyNoteLocationOverrides,
  type NoteWithRef,
} from "@/components/notes/model/note-model";
import {
  EMPTY_NOTE_BODY,
  createPlainTextNoteBody,
} from "@/lib/note-inline-content";
import {
  usePassageNotesUiState,
  type PassageNotesUiState,
} from "./use-passage-notes-ui-state";
import {
  clearLocalDraft,
  editDraftClientKey,
  newDraftClientKey,
  readLocalDraft,
  takeDiscardOnUnmount,
  writeLocalDraft,
  type PersistableDraft,
} from "@/lib/note-draft";

const USER = "user_1";

const clearSelectionMock = vi.fn();
let mockSelectionStart: number | null = null;
let mockSelectionEnd: number | null = null;

vi.mock("@/hooks/use-verse-selection", () => ({
  useVerseSelection: (
    onComplete: (sel: { startVerse: number; endVerse: number }) => void,
  ) => ({
    selectionStart: mockSelectionStart,
    selectionEnd: mockSelectionEnd,
    isSelecting: false,
    isInSelection: () => false,
    handleMouseDown: () => {},
    handleMouseEnter: () => {},
    handleMouseUp: () => {
      onComplete({ startVerse: 1, endVerse: 1 });
      return true;
    },
    clearSelection: clearSelectionMock,
  }),
}));

function defaultOptions() {
  return {
    book: "Genesis",
    chapter: 1,
    isFocusMode: false,
    singleVerseNotes: new Map(),
    passageNotesByAnchor: new Map(),
    verseToPassageAnchor: new Map(),
    onSaveNewNote: vi.fn().mockResolvedValue(undefined),
    onSaveEditNote: vi.fn().mockResolvedValue(undefined),
    onDeleteNote: vi.fn().mockResolvedValue(undefined),
    userId: USER,
  };
}

type Options = Parameters<typeof usePassageNotesUiState>[0];

function renderUiState(overrides: Partial<Options> = {}) {
  return renderHook(() =>
    usePassageNotesUiState({ ...defaultOptions(), ...overrides }),
  );
}

/** A loaded chapter with one unfinished note, `draft`; `rerender` syncs it. */
function renderSyncedChapter(draft: PersistableDraft) {
  const onSaveNewNote = vi.fn().mockResolvedValue(undefined);
  const hook = renderHook(
    (props: {
      chapterDrafts: PersistableDraft[];
      singleVerseNotes: Map<number, NoteWithRef[]>;
    }) =>
      usePassageNotesUiState({
        ...defaultOptions(),
        ...props,
        onSaveNewNote,
        chapterDraftsReady: true,
        chapterNotesReady: true,
      }),
    {
      initialProps: {
        chapterDrafts: [draft],
        singleVerseNotes: new Map<number, NoteWithRef[]>(),
      },
    },
  );
  return { ...hook, onSaveNewNote };
}

function genesisRef(startVerse: number, endVerse = startVerse) {
  return { book: "Genesis", chapter: 1, startVerse, endVerse };
}

function johnRef(startVerse: number, endVerse = startVerse) {
  return { book: "John", chapter: 1, startVerse, endVerse };
}

function noteOn(
  noteId: string,
  verseRef: NoteWithRef["verseRef"],
  content = "",
): NoteWithRef {
  return {
    noteId: noteId as Id<"notes">,
    content,
    tags: [],
    verseRef,
    createdAt: 0,
  };
}

function persistableDraft(args: {
  book?: string;
  chapter?: number;
  startVerse: number;
  endVerse?: number;
  /** Set when it still names the verses the draft started on. */
  editorKey?: string;
  text: string;
  noteId?: Id<"notes"> | string;
  updatedAt?: number;
}): PersistableDraft {
  const book = args.book ?? "Genesis";
  const chapter = args.chapter ?? 1;
  const { startVerse, endVerse = startVerse } = args;
  const editorKey = args.editorKey ?? `new:${startVerse}:${endVerse}`;
  return {
    clientKey: args.noteId
      ? editDraftClientKey(String(args.noteId))
      : newDraftClientKey(book, chapter, editorKey),
    ...(args.noteId ? { noteId: String(args.noteId) } : {}),
    body: createPlainTextNoteBody(args.text),
    content: args.text,
    tags: [],
    verseRef: { book, chapter, startVerse, endVerse },
    updatedAt: args.updatedAt ?? 10,
  };
}

const JOHN_SAVED_NOTE_ID = "note-6" as Id<"notes">;

function johnSavedOnSix(): NoteWithRef {
  return noteOn(JOHN_SAVED_NOTE_ID, johnRef(6), "saved on 6");
}

function johnUnfinishedDrafts(): PersistableDraft[] {
  return [
    persistableDraft({
      book: "John",
      startVerse: 12,
      text: "verse draft",
    }),
    persistableDraft({
      book: "John",
      startVerse: 8,
      endVerse: 10,
      text: "range draft",
    }),
    persistableDraft({
      book: "John",
      startVerse: 6,
      text: "second note",
    }),
    persistableDraft({
      book: "John",
      startVerse: 6,
      text: "edit stays closed",
      noteId: JOHN_SAVED_NOTE_ID,
    }),
  ];
}

function johnChapterOptions(
  overrides: Partial<ReturnType<typeof defaultOptions>> & {
    chapterDrafts?: PersistableDraft[];
  } = {},
) {
  return {
    ...defaultOptions(),
    book: "John",
    chapter: 1,
    singleVerseNotes: new Map([[6, [johnSavedOnSix()]]]),
    chapterDrafts: johnUnfinishedDrafts(),
    ...overrides,
  };
}

function expectJohnNewDraftsOpen(result: { current: PassageNotesUiState }) {
  expect(result.current.openEditors.get("new:12:12")?.kind).toBe("new");
  const range = result.current.openEditors.get("new:8:10");
  expect(range?.kind).toBe("new");
  if (range?.kind === "new") {
    expect(range.verseRef).toEqual(johnRef(8, 10));
    expect(range.snapshot?.body).toBe("range draft");
  }
  expect(result.current.newDraftsByAnchor.get(8)).toHaveLength(1);
  const second = result.current.openEditors.get("new:6:6");
  expect(second?.kind).toBe("new");
  if (second?.kind === "new") {
    expect(second.snapshot?.body).toBe("second note");
  }
  expect(result.current.openEditors.has(`edit:${JOHN_SAVED_NOTE_ID}`)).toBe(
    false,
  );
  expect(result.current.openEditors.size).toBe(3);
  expect(result.current.expandedPassageRanges).toEqual([
    { anchorVerse: 8, startVerse: 8, endVerse: 10 },
  ]);
}

function clickElement(el: Element) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  act(() => {
    el.dispatchEvent(event);
  });
}

describe("usePassageNotesUiState outside-click dismissal", () => {
  let outsideDiv: HTMLDivElement;
  let noteSurface: HTMLDivElement;
  let exemptToolbar: HTMLDivElement;

  beforeEach(() => {
    clearSelectionMock.mockReset();
    mockSelectionStart = null;
    mockSelectionEnd = null;
    outsideDiv = document.createElement("div");
    document.body.appendChild(outsideDiv);

    noteSurface = document.createElement("div");
    noteSurface.setAttribute("data-note-surface", "");
    document.body.appendChild(noteSurface);

    exemptToolbar = document.createElement("div");
    exemptToolbar.setAttribute("data-passage-dismiss-exempt", "");
    document.body.appendChild(exemptToolbar);
  });

  afterEach(() => {
    outsideDiv.remove();
    noteSurface.remove();
    exemptToolbar.remove();
  });

  function openVerseNotes(result: { current: PassageNotesUiState }) {
    act(() => {
      result.current.openVerseNotes(1);
    });
    expect(result.current.openVerseKeys.has(1)).toBe(true);
  }

  it("closes open verse notes when clicking ordinary outside space", () => {
    const { result } = renderUiState();
    openVerseNotes(result);

    clickElement(outsideDiv);

    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.selectedVerses.size).toBe(0);
  });

  it("does NOT close verse notes when clicking a note surface", () => {
    const { result } = renderUiState();
    openVerseNotes(result);

    clickElement(noteSurface);

    expect(result.current.openVerseKeys.has(1)).toBe(true);
  });

  it("does NOT close verse notes when clicking dismiss-exempt toolbar", () => {
    const { result } = renderUiState();
    openVerseNotes(result);

    clickElement(exemptToolbar);

    expect(result.current.openVerseKeys.has(1)).toBe(true);
    expect(result.current.selectedVerses.has(1)).toBe(true);
  });

  it("does NOT close verse notes when clicking a child of dismiss-exempt element", () => {
    const child = document.createElement("button");
    exemptToolbar.appendChild(child);

    const { result } = renderUiState();
    openVerseNotes(result);

    clickElement(child);

    expect(result.current.openVerseKeys.has(1)).toBe(true);

    child.remove();
  });

  it("preserves dirty editors on outside click", () => {
    const { result } = renderUiState();
    openVerseNotes(result);

    act(() => {
      result.current.handleAddNote(1);
    });

    const editorKey = Array.from(result.current.openEditors.keys())[0];
    expect(editorKey).toBeDefined();

    act(() => {
      result.current.notifyEditorDirty(editorKey, true);
    });
    expect(result.current.hasDirtyEditors).toBe(true);

    clickElement(outsideDiv);

    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.openEditors.has(editorKey)).toBe(true);
  });

  it("does NOT close an editor when clicking an overlay nudge", () => {
    const nudge = document.createElement("button");
    nudge.setAttribute("data-verse-nudge", "end:grow");
    document.body.appendChild(nudge);

    const { result } = renderUiState();
    act(() => {
      result.current.handleAddNote(1);
    });
    const key = Array.from(result.current.openEditors.keys())[0];

    clickElement(nudge);

    expect(result.current.openEditors.has(key)).toBe(true);
    nudge.remove();
  });
});

describe("usePassageNotesUiState expand all notes", () => {
  const passageNote = noteOn("n1", genesisRef(1, 2));
  const verseNote = noteOn("v5", genesisRef(5));

  it("collapseAllNotes closes open groups and clears the selection", () => {
    const { result } = renderUiState({
      passageNotesByAnchor: new Map([[1, [passageNote]]]),
      singleVerseNotes: new Map([[5, [verseNote]]]),
    });

    act(() => {
      result.current.openPassageNotes(1);
      result.current.openVerseNotes(5);
    });
    expect(result.current.openPassageKeys.has(1)).toBe(true);
    expect(result.current.openVerseKeys.has(5)).toBe(true);
    expect(result.current.selectedVerses.size).toBeGreaterThan(0);

    act(() => {
      result.current.collapseAllNotes();
    });

    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.selectedVerses.size).toBe(0);
  });

  // Passage 1–2 has no verse notes inside it; passage 3–6 holds verse 5's.
  function renderChapterWithNotes(isFocusMode = false) {
    const widePassage = noteOn("p3", genesisRef(3, 6));
    const verse9 = noteOn("v9", genesisRef(9));
    const passageNotesByAnchor = new Map([
      [1, [passageNote]],
      [3, [widePassage]],
    ]);
    const singleVerseNotes = new Map([
      [5, [verseNote]],
      [9, [verse9]],
    ]);
    return renderUiState({
      isFocusMode,
      passageNotesByAnchor,
      singleVerseNotes,
    });
  }

  it("expandAllNotes opens every group as if each were clicked", () => {
    const { result } = renderChapterWithNotes();
    expect(result.current.areAllNotesExpanded).toBe(false);

    act(() => {
      result.current.expandAllNotes();
    });

    expect([...result.current.openVerseKeys].sort()).toEqual([5, 9]);
    // An open passage would show verse 5's notes only as a pill.
    expect([...result.current.openPassageKeys]).toEqual([1]);
    expect(result.current.areAllNotesExpanded).toBe(true);
  });

  it("closes groups Expand all opened the usual ways", () => {
    const { result } = renderChapterWithNotes();
    act(() => {
      result.current.expandAllNotes();
    });

    act(() => {
      result.current.closeVerseNotes(9);
    });
    expect(result.current.areAllNotesExpanded).toBe(false);

    act(() => {
      result.current.closeNotesAndEditors();
    });
    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.openPassageKeys.size).toBe(0);
  });

  it("has nothing to expand in a chapter with no notes", () => {
    const { result } = renderUiState();
    expect(result.current.areAllNotesExpanded).toBe(false);
  });

  it("openNotesInSpan opens the groups between two verses, either way round", () => {
    const { result } = renderChapterWithNotes();

    act(() => {
      result.current.openNotesInSpan(6, 1);
    });

    expect([...result.current.openVerseKeys]).toEqual([5]);
    expect([...result.current.openPassageKeys]).toEqual([1]);
  });

  it("openNotesInSpan opens nothing in focus mode", () => {
    const { result } = renderChapterWithNotes(true);

    act(() => {
      result.current.openNotesInSpan(1, 9);
    });

    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.openPassageKeys.size).toBe(0);
  });

  it("opens the note groups in a requested range once notes are ready", () => {
    const outside = noteOn("v9", genesisRef(9));
    const { result, rerender } = renderHook(
      ({ ready }: { ready: boolean }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          chapterNotesReady: ready,
          openNotesInRange: { startVerse: 1, endVerse: 5 },
          passageNotesByAnchor: new Map([[1, [passageNote]]]),
          singleVerseNotes: new Map([
            [5, [verseNote]],
            [9, [outside]],
          ]),
        }),
      { initialProps: { ready: false } },
    );

    expect(result.current.openVerseKeys.size).toBe(0);

    rerender({ ready: true });

    expect(result.current.openVerseKeys.has(5)).toBe(true);
    expect(result.current.openVerseKeys.has(9)).toBe(false);
    expect(result.current.openPassageKeys.has(1)).toBe(true);

    act(() => {
      result.current.closeVerseNotes(5);
    });
    rerender({ ready: true });
    expect(result.current.openVerseKeys.has(5)).toBe(false);
  });

  it("opens a requested range again when it comes back after going away", () => {
    const { result, rerender } = renderHook(
      ({ isRequested }: { isRequested: boolean }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          openNotesInRange: isRequested ? { startVerse: 5, endVerse: 5 } : null,
          singleVerseNotes: new Map([[5, [verseNote]]]),
        }),
      { initialProps: { isRequested: true } },
    );
    act(() => {
      result.current.closeVerseNotes(5);
    });
    rerender({ isRequested: false });
    expect(result.current.openVerseKeys.has(5)).toBe(false);

    rerender({ isRequested: true });
    expect(result.current.openVerseKeys.has(5)).toBe(true);
  });

  it("opens only the verse group for a one-verse hit inside a passage", () => {
    const widePassage: NoteWithRef = {
      ...passageNote,
      verseRef: { ...passageNote.verseRef, startVerse: 3, endVerse: 7 },
    };
    const { result } = renderUiState({
      openNotesInRange: { startVerse: 5, endVerse: 5 },
      passageNotesByAnchor: new Map([[3, [widePassage]]]),
      singleVerseNotes: new Map([[5, [verseNote]]]),
    });

    expect(result.current.openVerseKeys.has(5)).toBe(true);
    expect(result.current.openPassageKeys.has(3)).toBe(false);
  });

  it("uses up a requested range that arrives in focus mode", () => {
    const { result, rerender } = renderHook(
      ({ focus }: { focus: boolean }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          isFocusMode: focus,
          openNotesInRange: { startVerse: 5, endVerse: 5 },
          singleVerseNotes: new Map([[5, [verseNote]]]),
        }),
      { initialProps: { focus: true } },
    );

    expect(result.current.openVerseKeys.has(5)).toBe(false);

    rerender({ focus: false });
    expect(result.current.openVerseKeys.has(5)).toBe(false);
  });

  it("collapses all notes with a dirty editor open, keeping the editor and its draft", () => {
    const key = newDraftClientKey("Genesis", 1, "new:1:1");
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("typed"),
      tags: [],
      verseRef: genesisRef(1),
      updatedAt: 1,
      synced: false,
    });
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
    });
    const editorKey = Array.from(result.current.openEditors.keys())[0];
    act(() => {
      result.current.notifyEditorDirty(editorKey, true);
    });
    act(() => {
      result.current.collapseAllNotes();
    });

    expect(result.current.openEditors.has(editorKey)).toBe(true);
    expect(readLocalDraft(USER, key)?.body).toEqual(
      createPlainTextNoteBody("typed"),
    );
  });
});

describe("usePassageNotesUiState Escape", () => {
  it("closes the editor with no dialog and keeps the draft", () => {
    const key = newDraftClientKey("Genesis", 1, "new:1:1");
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("typed"),
      tags: [],
      verseRef: genesisRef(1),
      updatedAt: 1,
      synced: false,
    });
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
    });
    const editorKey = Array.from(result.current.openEditors.keys())[0];
    act(() => {
      result.current.notifyEditorDirty(editorKey, true);
    });
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(readLocalDraft(USER, key)?.body).toEqual(
      createPlainTextNoteBody("typed"),
    );
  });

  it("leaves the editor open when Escape is for an open dialog", () => {
    const { result } = renderUiState();
    act(() => {
      result.current.handleAddNote(1);
    });
    expect(result.current.openEditors.size).toBe(1);

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.appendChild(dialog);
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(result.current.openEditors.size).toBe(1);
    dialog.remove();
  });
});

describe("usePassageNotesUiState single-verse click behavior", () => {
  const passageNote = noteOn("p1", genesisRef(1, 3));

  it("does not auto-open passage notes when clicking a passage anchor verse", () => {
    const { result } = renderUiState({
      passageNotesByAnchor: new Map([[1, [passageNote]]]),
      verseToPassageAnchor: new Map([
        [1, 1],
        [2, 1],
        [3, 1],
      ]),
    });

    act(() => {
      result.current.handleMouseUp();
    });

    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.openEditors.has("new:1:1")).toBe(true);
  });
});

describe("usePassageNotesUiState multiple editors", () => {
  it("keeps a note's editor open when Edit is clicked on it again", () => {
    const noteId = "n1" as Id<"notes">;
    const verseRef = genesisRef(3);
    const { result } = renderUiState();

    act(() => {
      result.current.startEditingNote(noteId, verseRef, 3, false);
    });
    act(() => {
      result.current.startEditingNote(noteId, verseRef, 3, false);
    });
    expect(result.current.editingNoteIds.has(noteId)).toBe(true);
    expect(result.current.openEditors.size).toBe(1);
  });
});

describe("usePassageNotesUiState editor cancellation", () => {
  const singleVerseNote = noteOn("n1", genesisRef(1));

  it("clears verse selection when cancelling a new draft on an empty verse", () => {
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
    });

    const editorKey = Array.from(result.current.openEditors.keys())[0];
    expect(editorKey).toBe("new:1:1");
    expect(result.current.selectedVerses.has(1)).toBe(true);

    act(() => {
      result.current.cancelEditor(editorKey);
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.selectedVerses.size).toBe(0);
  });

  it("preserves verse selection when cancelling a draft over open existing notes", () => {
    const { result } = renderUiState({
      singleVerseNotes: new Map([[1, [singleVerseNote]]]),
    });

    act(() => {
      result.current.openVerseNotes(1);
      result.current.handleAddNote(1);
    });

    const editorKey = Array.from(result.current.openEditors.keys())[0];
    expect(editorKey).toBe("new:1:1");
    expect(result.current.selectedVerses.has(1)).toBe(true);

    act(() => {
      result.current.cancelEditor(editorKey);
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.openVerseKeys.has(1)).toBe(true);
    expect(result.current.selectedVerses.has(1)).toBe(true);
  });

  it("closes a dirty editor when cancelEditor is called", () => {
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
    });
    const editorKey = Array.from(result.current.openEditors.keys())[0];
    act(() => {
      result.current.notifyEditorDirty(editorKey, true);
    });
    act(() => {
      result.current.cancelEditor(editorKey);
    });

    expect(result.current.openEditors.size).toBe(0);
  });

  it("does not make a draft when Cancel is pressed on an unchanged saved note", () => {
    const saved = noteOn("n1", genesisRef(1), "saved");
    const { result } = renderUiState({
      singleVerseNotes: new Map([[1, [saved]]]),
    });

    act(() => {
      result.current.startEditingNote(saved.noteId, saved.verseRef, 1, false);
    });
    const editorKey = Array.from(result.current.openEditors.keys())[0];
    act(() => {
      result.current.cancelEditor(editorKey);
    });

    expect(result.current.openEditors.size).toBe(0);
  });

  it("marks a restored edit draft dirty against the saved note", () => {
    const saved = noteOn("n1", genesisRef(1), "saved");
    const key = editDraftClientKey(saved.noteId);
    const { result } = renderUiState({
      singleVerseNotes: new Map([[1, [saved]]]),
      chapterDrafts: [
        {
          clientKey: key,
          noteId: saved.noteId,
          body: createPlainTextNoteBody("saved EDAR"),
          content: "saved EDAR",
          tags: [],
          verseRef: saved.verseRef,
          updatedAt: 5,
        },
      ],
    });

    act(() => {
      result.current.startEditingNote(saved.noteId, saved.verseRef, 1, false);
    });
    const editorKey = Array.from(result.current.openEditors.keys())[0];
    expect(result.current.hasDirtyEditors).toBe(true);
    expect(editorKey).toBe(`edit:${saved.noteId}`);
  });

  it("clears lingering selection state when the last verse note is deleted", () => {
    const { result } = renderUiState({
      singleVerseNotes: new Map([[1, [singleVerseNote]]]),
    });

    act(() => {
      result.current.openVerseNotes(1);
    });

    expect(result.current.openVerseKeys.has(1)).toBe(true);
    expect(result.current.selectedVerses.has(1)).toBe(true);

    act(() => {
      result.current.handleNoteDeleteCleanup("n1" as Id<"notes">, 1, false);
    });

    expect(result.current.openVerseKeys.has(1)).toBe(false);
    expect(result.current.selectedVerses.has(1)).toBe(false);
    expect(result.current.isPassageSelection).toBe(false);
    expect(clearSelectionMock).toHaveBeenCalled();
  });
});

describe("usePassageNotesUiState focus mode save behavior", () => {
  const singleVerseNote = noteOn("single-1", genesisRef(1));

  const passageNote = noteOn("passage-3", genesisRef(3, 5));

  it("keeps only the most recently opened verse when focus mode is enabled", () => {
    const { result } = renderUiState({
      singleVerseNotes: new Map([
        [1, [singleVerseNote]],
        [2, [noteOn("single-2", genesisRef(2))]],
      ]),
    });

    act(() => {
      result.current.openVerseNotes(1);
      result.current.openVerseNotes(2);
    });

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openVerseKeys).toEqual(new Set([2]));
    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.selectedVerses).toEqual(new Set([2]));
  });

  it("keeps only the most recently opened passage when focus mode is enabled", () => {
    const { result } = renderUiState({
      passageNotesByAnchor: new Map([
        [3, [passageNote]],
        [7, [noteOn("passage-7", genesisRef(7, 8))]],
      ]),
    });

    act(() => {
      result.current.openPassageNotes(3);
      result.current.openPassageNotes(7);
    });

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openPassageKeys).toEqual(new Set([7]));
    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.selectedVerses).toEqual(new Set([7, 8]));
  });

  it("prefers the focused editor over a newer non-editor target", () => {
    const { result } = renderUiState({
      singleVerseNotes: new Map([
        [1, [singleVerseNote]],
        [2, [noteOn("single-2", genesisRef(2))]],
      ]),
    });

    act(() => {
      result.current.handleAddNote(1);
    });

    act(() => {
      result.current.openVerseNotes(2);
      result.current.handleEditorFocus("new:1:1");
    });

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openEditors.has("new:1:1")).toBe(true);
    expect(result.current.openEditors.size).toBe(1);
    expect(result.current.openVerseKeys).toEqual(new Set([1]));
    expect(result.current.selectedVerses).toEqual(new Set([1]));
  });

  it("prefers the current selection when no editor is focused", () => {
    mockSelectionStart = 4;
    mockSelectionEnd = 6;

    const { result, rerender } = renderUiState();

    act(() => {
      result.current.openVerseNotes(2);
    });

    rerender();

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openPassageKeys).toEqual(new Set([4]));
    expect(result.current.openVerseKeys.size).toBe(0);
    expect(result.current.selectedVerses).toEqual(new Set([4, 5, 6]));
  });

  it("preserves dirty non-focused editors during normalization", () => {
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
      result.current.handleAddNote(2);
    });

    act(() => {
      result.current.notifyEditorDirty("new:1:1", true);
      result.current.notifyEditorDirty("new:2:2", true);
      result.current.handleEditorFocus("new:2:2");
    });

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openEditors.size).toBe(2);
    expect(result.current.openEditors.has("new:1:1")).toBe(true);
    expect(result.current.openEditors.has("new:2:2")).toBe(true);
    expect(result.current.hasDirtyEditors).toBe(true);
    expect(result.current.openVerseKeys).toEqual(new Set([2]));
    expect(result.current.selectedVerses).toEqual(new Set([1, 2]));
  });

  it("retains the focused dirty editor during normalization", () => {
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(3);
    });

    act(() => {
      result.current.notifyEditorDirty("new:3:3", true);
      result.current.handleEditorFocus("new:3:3");
    });

    act(() => {
      result.current.normalizeForFocusMode();
    });

    expect(result.current.openEditors.has("new:3:3")).toBe(true);
    expect(result.current.hasDirtyEditors).toBe(true);
    expect(result.current.selectedVerses).toEqual(new Set([3]));
  });

  it("advances to the next verse draft after saving a single-verse note", async () => {
    const { result } = renderUiState({
      isFocusMode: true,
    });

    act(() => {
      result.current.handleAddNote(1);
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(1), EMPTY_NOTE_BODY, []);
    });

    expect(result.current.openEditors.size).toBe(1);
    expect(result.current.openEditors.has("new:2:2")).toBe(true);
    expect(result.current.selectedVerses).toEqual(new Set([2]));
    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.openVerseKeys.size).toBe(0);
  });

  it("opens the next verse with its draft after Done in Focus", async () => {
    const { result } = renderUiState({
      isFocusMode: true,
      chapterDrafts: [
        persistableDraft({ startVerse: 2, text: "already typing" }),
      ],
    });

    act(() => {
      result.current.handleAddNote(1);
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(1), EMPTY_NOTE_BODY, []);
    });

    const next = result.current.openEditors.get("new:2:2");
    expect(next?.kind).toBe("new");
    expect(next?.snapshot?.body).toBe("already typing");
  });

  it("opens the next verse notes when the auto-advanced verse already has notes", async () => {
    const nextVerseNote = noteOn("n2", genesisRef(2));

    const { result } = renderUiState({
      isFocusMode: true,
      singleVerseNotes: new Map([[2, [nextVerseNote]]]),
    });

    act(() => {
      result.current.handleAddNote(1);
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(1), EMPTY_NOTE_BODY, []);
    });

    expect(result.current.openEditors.size).toBe(1);
    expect(result.current.openEditors.has("new:2:2")).toBe(true);
    expect(result.current.selectedVerses).toEqual(new Set([2]));
    expect(result.current.openVerseKeys).toEqual(new Set([2]));
    expect(result.current.openPassageKeys.size).toBe(0);
  });

  it("stops at the end of the chapter when saving the final verse", async () => {
    const { result } = renderUiState({
      isFocusMode: true,
    });

    act(() => {
      result.current.handleAddNote(31);
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(31), EMPTY_NOTE_BODY, []);
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.openVerseKeys).toEqual(new Set([31]));
    expect(result.current.openPassageKeys.size).toBe(0);
  });

  it("keeps passage-note saves unchanged in focus mode", async () => {
    const { result } = renderUiState({
      isFocusMode: true,
    });

    act(() => {
      result.current.startCreatingPassageNote(genesisRef(3, 5));
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(3, 5), EMPTY_NOTE_BODY, []);
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.openPassageKeys).toEqual(new Set([3]));
    expect(result.current.openVerseKeys.size).toBe(0);
  });

  it("keeps non-focus single-verse saves unchanged", async () => {
    const { result } = renderUiState();

    act(() => {
      result.current.handleAddNote(1);
    });

    await act(async () => {
      await result.current.handleSaveNew(genesisRef(1), EMPTY_NOTE_BODY, []);
    });

    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.openEditors.has("new:2:2")).toBe(false);
    expect(result.current.openVerseKeys).toEqual(new Set([1]));
  });
});

describe("usePassageNotesUiState retargetNewDraft", () => {
  function renderJohn() {
    return renderUiState({
      book: "John",
      chapter: 1,
    });
  }

  it("keeps the create-time key, dirty bit, and snapshot across 16 → 16–17 → 15–17", () => {
    const { result } = renderJohn();

    act(() => {
      result.current.handleAddNote(16);
    });
    expect(result.current.openEditors.has("new:16:16")).toBe(true);

    act(() => {
      result.current.notifyEditorDirty("new:16:16", true);
    });

    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(16, 17), {
        body: "Draft stays",
        tags: ["hope"],
      });
    });
    expect(result.current.inPlaceRetargetActive).toBe(false);
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(15, 17), {
        body: "Draft stays",
        tags: ["hope"],
      });
    });

    const slot = result.current.openEditors.get("new:16:16");
    expect(slot?.kind).toBe("new");
    if (slot?.kind !== "new") return;
    expect(slot.editorKey).toBe("new:16:16");
    expect(slot.verseRef).toEqual(johnRef(15, 17));
    expect(slot.snapshot).toEqual({ body: "Draft stays", tags: ["hope"] });
    expect(result.current.hasDirtyEditors).toBe(true);
    expect(result.current.retargetingEditorKey).toBe("new:16:16");
    expect(result.current.inPlaceRetargetActive).toBe(true);
    expect(result.current.newDraftsByAnchor.get(15)?.[0]).toMatchObject({
      editorKey: "new:16:16",
      snapshot: { body: "Draft stays", tags: ["hope"] },
    });
    expect(result.current.newDraftsByAnchor.has(16)).toBe(false);
    expect(result.current.selectedVerses).toEqual(new Set([15, 16, 17]));
    expect(result.current.isPassageSelection).toBe(true);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 15, startVerse: 15, endVerse: 17 },
    ]);
  });

  it("no-ops when the span is unchanged or the key is an edit slot", () => {
    const { result } = renderJohn();
    act(() => {
      result.current.handleAddNote(16);
    });
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(16), {
        body: "ignored",
        tags: [],
      });
    });
    const slot = result.current.openEditors.get("new:16:16");
    expect(slot?.kind).toBe("new");
    if (slot?.kind === "new") expect(slot.snapshot).toBeUndefined();
    expect(result.current.retargetingEditorKey).toBeNull();
    expect(result.current.inPlaceRetargetActive).toBe(false);

    act(() => {
      result.current.startEditingNote(
        "note-16" as Id<"notes">,
        johnRef(16),
        16,
        false,
      );
    });
    const editSlot = result.current.openEditors.get("edit:note-16");
    act(() => {
      result.current.retargetNewDraft("edit:note-16", johnRef(15, 16), {
        body: "nope",
        tags: [],
      });
    });
    expect(result.current.openEditors.get("edit:note-16")).toEqual(editSlot);
  });

  it("does not arm in-place retarget motion on first 1→2 grouping", () => {
    const { result } = renderJohn();
    act(() => {
      result.current.handleAddNote(16);
    });
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(16, 17), {
        body: "first group",
        tags: [],
      });
    });
    expect(result.current.retargetingEditorKey).toBe("new:16:16");
    expect(result.current.inPlaceRetargetActive).toBe(false);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 16, startVerse: 16, endVerse: 17 },
    ]);
  });

  it("treats the current span as occupancy and allocates a new key for the freed verse", () => {
    const { result } = renderJohn();
    act(() => {
      result.current.handleAddNote(16);
    });
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(16, 17), {
        body: "kept",
        tags: [],
      });
    });
    act(() => {
      result.current.startCreatingPassageNote(johnRef(16, 17));
    });
    expect(result.current.openEditors.size).toBe(1);

    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(17), {
        body: "kept",
        tags: [],
      });
    });
    act(() => {
      result.current.handleAddNote(16);
    });

    expect(result.current.openEditors.size).toBe(2);
    const moved = result.current.openEditors.get("new:16:16");
    expect(moved?.kind).toBe("new");
    if (moved?.kind === "new") expect(moved.verseRef).toEqual(johnRef(17));
    const reopened = result.current.openEditors.get("new:16:16:2");
    expect(reopened?.kind).toBe("new");
    if (reopened?.kind === "new") {
      expect(reopened.verseRef).toEqual(johnRef(16));
    }
  });

  it("saves and cancels a retargeted draft by its original key at the new span", async () => {
    const onSaveNewNote = vi.fn().mockResolvedValue(undefined);
    const { result } = renderUiState({
      book: "John",
      chapter: 1,
      onSaveNewNote,
    });

    act(() => {
      result.current.handleAddNote(16);
    });
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(16, 17), {
        body: "kept",
        tags: ["a"],
      });
    });

    await act(async () => {
      await result.current.handleSaveNew(johnRef(16, 17), EMPTY_NOTE_BODY, [
        "a",
      ]);
    });

    expect(onSaveNewNote).toHaveBeenCalledWith(
      johnRef(16, 17),
      EMPTY_NOTE_BODY,
      ["a"],
    );
    expect(result.current.openEditors.size).toBe(0);
    expect(result.current.retargetingEditorKey).toBeNull();
    expect(result.current.inPlaceRetargetActive).toBe(false);

    act(() => {
      result.current.handleAddNote(16);
    });
    act(() => {
      result.current.retargetNewDraft("new:16:16", johnRef(15, 16), {
        body: "kept",
        tags: [],
      });
    });
    act(() => {
      result.current.cancelEditor("new:16:16");
    });
    expect(result.current.openEditors.size).toBe(0);
  });
});

describe("usePassageNotesUiState retargetEditNote", () => {
  const savedNoteId = "note-16" as Id<"notes">;

  function renderJohn() {
    return renderUiState({
      book: "John",
      chapter: 1,
    });
  }

  it("updates a saved note's live verseRef and arms grouping", () => {
    const { result } = renderJohn();
    act(() => {
      result.current.startEditingNote(savedNoteId, johnRef(16), 16, false);
    });

    act(() => {
      result.current.retargetEditNote(savedNoteId, johnRef(16, 17), {
        body: "Saved body",
        tags: ["hope"],
      });
    });

    const slot = result.current.openEditors.get("edit:note-16");
    expect(slot?.kind).toBe("edit");
    if (slot?.kind !== "edit") return;
    expect(slot.verseRef).toEqual(johnRef(16, 17));
    expect(slot.originalVerseRef).toEqual(johnRef(16));
    expect(slot.snapshot).toEqual({ body: "Saved body", tags: ["hope"] });
    expect(result.current.savedEditOverrides.get(savedNoteId)?.rangeDirty).toBe(
      true,
    );
    expect(result.current.inPlaceRetargetActive).toBe(false);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 16, startVerse: 16, endVerse: 17 },
    ]);
    expect(result.current.editComposersByAnchor.get(16)?.[0]?.noteId).toBe(
      savedNoteId,
    );

    const liveSingle: NoteWithRef = {
      noteId: savedNoteId,
      content: "Saved body",
      tags: ["hope"],
      verseRef: johnRef(16),
      createdAt: 1,
    };
    const resolved = applyNoteLocationOverrides(
      new Map([[16, [liveSingle]]]),
      new Map(),
      new Map(),
      new Map([[savedNoteId, slot.verseRef]]),
    );
    expect(resolved.singleVerseNotes.get(16)).toBeUndefined();
    expect(resolved.passageNotesByAnchor.get(16)?.[0]?.verseRef).toEqual(
      johnRef(16, 17),
    );
    expect(resolved.verseToPassageAnchor.get(16)).toBe(16);
    expect(resolved.verseToPassageAnchor.get(17)).toBe(16);
  });

  it("passes the retargeted verseRef on save and skips it when unchanged", async () => {
    const onSaveEditNote = vi.fn().mockResolvedValue(undefined);
    const { result } = renderUiState({
      book: "John",
      chapter: 1,
      onSaveEditNote,
    });

    act(() => {
      result.current.startEditingNote(savedNoteId, johnRef(16), 16, false);
    });
    await act(async () => {
      await result.current.handleSaveEdit(savedNoteId, EMPTY_NOTE_BODY, [
        "hope",
      ]);
    });
    expect(onSaveEditNote).toHaveBeenCalledWith(
      savedNoteId,
      EMPTY_NOTE_BODY,
      ["hope"],
      undefined,
    );

    act(() => {
      result.current.startEditingNote(savedNoteId, johnRef(16), 16, false);
    });
    act(() => {
      result.current.retargetEditNote(savedNoteId, johnRef(15, 16), {
        body: "Saved body",
        tags: ["hope"],
      });
    });
    await act(async () => {
      await result.current.handleSaveEdit(savedNoteId, EMPTY_NOTE_BODY, [
        "hope",
      ]);
    });
    expect(onSaveEditNote).toHaveBeenLastCalledWith(
      savedNoteId,
      EMPTY_NOTE_BODY,
      ["hope"],
      johnRef(15, 16),
    );
  });
});

describe("usePassageNotesUiState draft overlap with saved passages", () => {
  const saved715 = noteOn("john-7-15", johnRef(7, 15), "Saved 7–15");
  const saved1215 = noteOn("john-12-15", johnRef(12, 15), "Saved 12–15");

  function renderJohnWithPassages(
    passageNotesByAnchor: Map<number, NoteWithRef[]>,
  ) {
    return renderUiState({
      book: "John",
      chapter: 1,
      passageNotesByAnchor,
    });
  }

  it("collapses an expanded saved passage when a draft grows into it", () => {
    const { result } = renderJohnWithPassages(new Map([[7, [saved715]]]));

    act(() => {
      result.current.openPassageNotes(7);
    });
    expect(result.current.openPassageKeys).toEqual(new Set([7]));
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 7, startVerse: 7, endVerse: 15 },
    ]);

    act(() => {
      result.current.handleAddNote(4);
    });
    act(() => {
      result.current.retargetNewDraft("new:4:4", johnRef(4, 11), {
        body: "draft",
        tags: [],
      });
    });

    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 4, startVerse: 4, endVerse: 11 },
    ]);
    expect(result.current.newDraftsByAnchor.get(4)?.[0]?.verseRef).toEqual(
      johnRef(4, 11),
    );
  });

  it("keeps a closed saved note closed when a draft covers its start", () => {
    const byAnchor = new Map([[12, [saved1215]]]);
    const { result } = renderJohnWithPassages(byAnchor);

    act(() => {
      result.current.handleAddNote(4);
    });
    act(() => {
      result.current.retargetNewDraft("new:4:4", johnRef(4, 12), {
        body: "draft",
        tags: [],
      });
    });

    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 4, startVerse: 4, endVerse: 12 },
    ]);
  });

  it("collapses an intersecting open passage for a fresh multi-verse draft", () => {
    const { result } = renderJohnWithPassages(new Map([[7, [saved715]]]));

    act(() => {
      result.current.openPassageNotes(7);
    });
    act(() => {
      result.current.startCreatingPassageNote(johnRef(4, 11));
    });

    expect(result.current.openPassageKeys.size).toBe(0);
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 4, startVerse: 4, endVerse: 11 },
    ]);
  });
});

describe("persisted draft reload", () => {
  it("keeps a reopened new-note draft through Expand all and Collapse all", () => {
    const drafts: PersistableDraft[] = [
      {
        clientKey: "new/Genesis/1/new:1:1",
        body: { version: 1, segments: [{ type: "text", text: "keep me" }] },
        content: "keep me",
        tags: ["grace"],
        verseRef: genesisRef(1),
        updatedAt: 10,
      },
    ];
    const { result } = renderUiState({
      chapterDrafts: drafts,
    });

    expect(result.current.openEditors.get("new:1:1")?.kind).toBe("new");

    act(() => {
      result.current.expandAllNotes();
    });
    act(() => {
      result.current.collapseAllNotes();
    });

    const reopened = result.current.openEditors.get("new:1:1");
    expect(reopened?.kind).toBe("new");
    if (reopened?.kind !== "new") return;
    expect(reopened.draftClientKey).toBe("new/Genesis/1/new:1:1");
    expect(reopened.snapshot?.body).toBe("keep me");
  });

  it("does not overwrite an editor that is already open", () => {
    const { result, rerender } = renderHook(
      (drafts: PersistableDraft[]) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          chapterDrafts: drafts,
        }),
      { initialProps: [] as PersistableDraft[] },
    );

    act(() => {
      result.current.handleAddNote(1);
    });
    const before = result.current.openEditors.get("new:1:1");

    rerender([
      {
        clientKey: "new/Genesis/1/new:1:1",
        body: { version: 1, segments: [{ type: "text", text: "remote" }] },
        content: "remote",
        tags: [],
        verseRef: genesisRef(1),
        updatedAt: 99,
      },
    ]);

    expect(result.current.openEditors.get("new:1:1")).toBe(before);
    expect(result.current.openEditors.get("new:1:1")?.snapshot).toBeUndefined();
  });

  it("loads an edit draft only when opening that note", () => {
    const noteId = "note-1" as Id<"notes">;
    const saved: NoteWithRef = {
      noteId,
      content: "saved",
      tags: [],
      verseRef: genesisRef(1),
      createdAt: 1,
    };
    const { result } = renderUiState({
      singleVerseNotes: new Map([[1, [saved]]]),
      chapterDrafts: [
        {
          clientKey: `edit/${noteId}`,
          noteId,
          body: {
            version: 1,
            segments: [{ type: "text", text: "draft edit" }],
          },
          content: "draft edit",
          tags: [],
          verseRef: saved.verseRef,
          updatedAt: 5,
        },
      ],
    });

    expect(result.current.openEditors.size).toBe(0);

    act(() => {
      result.current.startEditingNote(noteId, saved.verseRef, 1, false);
    });
    const slot = result.current.openEditors.get(`edit:${noteId}`);
    expect(slot?.kind).toBe("edit");
    if (slot?.kind !== "edit") return;
    expect(slot.snapshot?.body).toBe("draft edit");
    expect(slot.savedBaseline.content).toBe("saved");
  });

  it.each([
    { draftRef: johnRef(9), openVerses: [9], openPassages: [] },
    { draftRef: johnRef(8, 10), openVerses: [], openPassages: [8] },
  ])(
    "opens only the verses an edit draft moved to",
    ({ draftRef, openVerses, openPassages }) => {
      const saved = johnSavedOnSix();
      const { result } = renderUiState({
        book: "John",
        singleVerseNotes: new Map([[6, [saved]]]),
        chapterDrafts: [
          persistableDraft({
            ...draftRef,
            noteId: saved.noteId,
            text: "moved",
          }),
        ],
      });

      act(() => {
        result.current.startEditingNote(saved.noteId, saved.verseRef, 6, false);
      });
      expect(
        result.current.openEditors.get(`edit:${saved.noteId}`)?.verseRef,
      ).toEqual(draftRef);
      expect([...result.current.openVerseKeys]).toEqual(openVerses);
      expect([...result.current.openPassageKeys]).toEqual(openPassages);
    },
  );

  it("closes an edit editor and drops its local key when the note is gone", () => {
    const noteId = "note-1" as Id<"notes">;
    const key = editDraftClientKey(noteId);
    const saved: NoteWithRef = {
      noteId,
      content: "saved",
      tags: [],
      verseRef: genesisRef(1),
      createdAt: 1,
    };
    writeLocalDraft(USER, {
      clientKey: key,
      noteId,
      body: { version: 1, segments: [{ type: "text", text: "draft edit" }] },
      tags: [],
      verseRef: saved.verseRef,
      updatedAt: 5,
      synced: false,
    });
    const { result, rerender } = renderHook(
      (notes: Map<number, NoteWithRef[]>) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          singleVerseNotes: notes,
        }),
      { initialProps: new Map([[1, [saved]]]) },
    );

    act(() => {
      result.current.startEditingNote(noteId, saved.verseRef, 1, false);
    });
    expect(result.current.openEditors.has(`edit:${noteId}`)).toBe(true);

    rerender(new Map());
    expect(result.current.openEditors.has(`edit:${noteId}`)).toBe(false);
    expect(readLocalDraft(USER, key)).toBeNull();
    takeDiscardOnUnmount(key);
  });

  it("does not reopen draft text after the merged list drops that draft", () => {
    const clientKey = newDraftClientKey("Genesis", 1, "new:12:12");
    const persisted: PersistableDraft = {
      clientKey,
      body: createPlainTextNoteBody("Offline only draft v12"),
      content: "Offline only draft v12",
      tags: [],
      verseRef: genesisRef(12),
      updatedAt: 5,
    };
    const { result, rerender } = renderHook(
      (chapterDrafts: PersistableDraft[]) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          chapterDrafts,
        }),
      { initialProps: [persisted] },
    );

    act(() => {
      for (const key of result.current.openEditors.keys()) {
        result.current.cancelEditor(key);
      }
    });
    rerender([]);

    act(() => {
      result.current.handleAddNote(12);
    });
    const slot = result.current.openEditors.get("new:12:12");
    expect(slot?.kind).toBe("new");
    if (slot?.kind !== "new") return;
    expect(slot.snapshot).toBeUndefined();
  });

  it("opens a grown range on that span even when the client key still names the original verse", () => {
    const { result } = renderUiState({
      book: "John",
      chapter: 1,
      chapterDrafts: [
        persistableDraft({
          book: "John",
          editorKey: "new:8:8",
          startVerse: 8,
          endVerse: 10,
          text: "grew to 10",
        }),
      ],
    });

    const opened = result.current.openEditors.get("new:8:10");
    expect(opened?.kind).toBe("new");
    if (opened?.kind !== "new") return;
    expect(opened.verseRef).toEqual(johnRef(8, 10));
    expect(opened.draftClientKey).toBe(newDraftClientKey("John", 1, "new:8:8"));
    expect(result.current.expandedPassageRanges).toEqual([
      { anchorVerse: 8, startVerse: 8, endVerse: 10 },
    ]);
  });

  it("opens every new-note draft on reload", () => {
    const { result } = renderHook(() =>
      usePassageNotesUiState(johnChapterOptions()),
    );
    expectJohnNewDraftsOpen(result);
  });

  it("opens every new-note draft after navigating to the chapter", () => {
    const { result, rerender } = renderHook(
      (props: {
        book: string;
        chapter: number;
        chapterDrafts: PersistableDraft[];
        singleVerseNotes: Map<number, NoteWithRef[]>;
      }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          book: props.book,
          chapter: props.chapter,
          chapterDrafts: props.chapterDrafts,
          singleVerseNotes: props.singleVerseNotes,
        }),
      {
        initialProps: {
          book: "Exodus",
          chapter: 2,
          chapterDrafts: [] as PersistableDraft[],
          singleVerseNotes: new Map<number, NoteWithRef[]>(),
        },
      },
    );

    expect(result.current.openEditors.size).toBe(0);

    rerender({
      book: "John",
      chapter: 1,
      chapterDrafts: johnUnfinishedDrafts(),
      singleVerseNotes: new Map([[6, [johnSavedOnSix()]]]),
    });
    expectJohnNewDraftsOpen(result);

    rerender({
      book: "Exodus",
      chapter: 2,
      chapterDrafts: [],
      singleVerseNotes: new Map(),
    });
    expect(result.current.openEditors.size).toBe(0);

    rerender({
      book: "John",
      chapter: 1,
      chapterDrafts: johnUnfinishedDrafts(),
      singleVerseNotes: new Map([[6, [johnSavedOnSix()]]]),
    });
    expectJohnNewDraftsOpen(result);
  });

  it("opens every new-note draft in a new tab once the merged list arrives", () => {
    const { result, rerender } = renderHook(
      (props: { chapterDrafts: PersistableDraft[]; ready: boolean }) =>
        usePassageNotesUiState({
          ...johnChapterOptions(),
          chapterDrafts: props.chapterDrafts,
          chapterDraftsReady: props.ready,
        }),
      {
        initialProps: {
          chapterDrafts: [] as PersistableDraft[],
          ready: false,
        },
      },
    );

    expect(result.current.openEditors.size).toBe(0);

    rerender({ chapterDrafts: johnUnfinishedDrafts(), ready: true });
    expectJohnNewDraftsOpen(result);
  });

  it("opens remaining drafts when the server list arrives as part of chapter open", () => {
    const verse = persistableDraft({
      book: "John",
      startVerse: 12,
      text: "offline verse",
    });
    const range = persistableDraft({
      book: "John",
      startVerse: 8,
      endVerse: 10,
      text: "range after reconnect",
    });
    const { result, rerender } = renderHook(
      (props: { chapterDrafts: PersistableDraft[]; ready: boolean }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          book: "John",
          chapter: 1,
          chapterDrafts: props.chapterDrafts,
          chapterDraftsReady: props.ready,
        }),
      { initialProps: { chapterDrafts: [verse], ready: false } },
    );

    expect(result.current.openEditors.get("new:12:12")?.kind).toBe("new");
    expect(result.current.openEditors.has("new:8:10")).toBe(false);

    rerender({ chapterDrafts: [verse, range], ready: true });

    expect(result.current.openEditors.get("new:12:12")?.kind).toBe("new");
    const openedRange = result.current.openEditors.get("new:8:10");
    expect(openedRange?.kind).toBe("new");
    if (openedRange?.kind !== "new") return;
    expect(openedRange.verseRef.endVerse).toBe(10);
    expect(openedRange.autoFocus).toBe(false);
  });

  it("does not auto-open a draft that appears after the chapter has settled (F25)", () => {
    const verse = persistableDraft({
      book: "John",
      startVerse: 12,
      text: "already open",
    });
    const later = persistableDraft({
      book: "John",
      startVerse: 8,
      endVerse: 10,
      text: "started on the other device",
    });
    const { result, rerender } = renderHook(
      (chapterDrafts: PersistableDraft[]) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          book: "John",
          chapter: 1,
          chapterDrafts,
          chapterDraftsReady: true,
        }),
      { initialProps: [verse] },
    );

    expect(result.current.openEditors.get("new:12:12")?.kind).toBe("new");
    rerender([verse, later]);
    expect(result.current.openEditors.has("new:8:10")).toBe(false);
    expect(result.current.openEditors.size).toBe(1);
  });

  it("closes an auto-opened editor when the other device clicks Done and this one did not type (F22)", () => {
    const draft = persistableDraft({
      startVerse: 21,
      text: "shared",
    });
    clearLocalDraft(USER, draft.clientKey);
    const { result, rerender, onSaveNewNote } = renderSyncedChapter(draft);

    const opened = result.current.openEditors.get("new:21:21");
    expect(opened?.kind).toBe("new");
    if (opened?.kind !== "new") return;
    expect(opened.autoFocus).toBe(false);

    const saved = noteOn("note-done", draft.verseRef, "shared");
    rerender({
      chapterDrafts: [],
      singleVerseNotes: new Map([[21, [saved]]]),
    });

    expect(result.current.openEditors.has("new:21:21")).toBe(false);
    expect(result.current.openVerseKeys.has(21)).toBe(true);
    expect(onSaveNewNote).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(draft.clientKey)).toBe(true);
  });

  it("closes an auto-opened editor on remote Done after a range-only change (F22)", () => {
    const draft = persistableDraft({
      startVerse: 6,
      text: "shared",
    });
    const rangedRef = { ...draft.verseRef, endVerse: 7 };
    clearLocalDraft(USER, draft.clientKey);
    writeLocalDraft(USER, {
      clientKey: draft.clientKey,
      body: createPlainTextNoteBody("shared"),
      tags: [],
      verseRef: rangedRef,
      updatedAt: 20,
      synced: false,
    });
    const { result, rerender, onSaveNewNote } = renderSyncedChapter(draft);

    const opened = result.current.openEditors.get("new:6:6");
    expect(opened?.kind).toBe("new");
    if (opened?.kind !== "new") return;
    expect(opened.autoFocus).toBe(false);

    act(() => {
      result.current.retargetNewDraft("new:6:6", rangedRef, {
        body: "shared",
        tags: [],
      });
    });
    expect(result.current.selectedVerses).toEqual(new Set([6, 7]));
    expect(result.current.isPassageSelection).toBe(true);

    const saved = noteOn("note-done-6", draft.verseRef, "shared");
    rerender({
      chapterDrafts: [{ ...draft, verseRef: rangedRef, onlyOnDevice: true }],
      singleVerseNotes: new Map([[6, [saved]]]),
    });

    expect(result.current.openEditors.has("new:6:6")).toBe(false);
    expect(result.current.openVerseKeys.has(6)).toBe(true);
    expect(result.current.openPassageKeys.has(6)).toBe(false);
    expect(result.current.selectedVerses).toEqual(new Set());
    expect(result.current.isPassageSelection).toBe(false);
    expect(onSaveNewNote).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(draft.clientKey)).toBe(true);
    expect(readLocalDraft(USER, draft.clientKey)).toBeNull();
  });

  it.each([
    ["on the server", {}],
    ["not yet on the server", { onlyOnDevice: true as const }],
  ])(
    "keeps a reopened draft %s when a note is saved on a verse inside it",
    (_case, flags) => {
      const range = {
        ...persistableDraft({
          startVerse: 8,
          endVerse: 10,
          text: "range draft",
        }),
        ...flags,
      };
      writeLocalDraft(USER, { ...range, synced: !range.onlyOnDevice });
      const { result, rerender } = renderHook(
        (singleVerseNotes: Map<number, NoteWithRef[]>) =>
          usePassageNotesUiState({
            ...defaultOptions(),
            chapterDrafts: [range],
            singleVerseNotes,
          }),
        { initialProps: new Map<number, NoteWithRef[]>() },
      );

      rerender(
        new Map([
          [
            9,
            [
              noteOn(
                "note-9",
                { ...range.verseRef, startVerse: 9, endVerse: 9 },
                "verse 9",
              ),
            ],
          ],
        ]),
      );

      expect(result.current.openEditors.has("new:8:10")).toBe(true);
      expect(readLocalDraft(USER, range.clientKey)).not.toBeNull();
      expect(takeDiscardOnUnmount(range.clientKey)).toBe(false);
      clearLocalDraft(USER, range.clientKey);
    },
  );

  it("gives a note started before the drafts load its own key", () => {
    const { result, rerender } = renderHook(
      (props: { chapterDrafts: PersistableDraft[]; ready: boolean }) =>
        usePassageNotesUiState({
          ...defaultOptions(),
          chapterDrafts: props.chapterDrafts,
          chapterDraftsReady: props.ready,
        }),
      {
        initialProps: { chapterDrafts: [] as PersistableDraft[], ready: false },
      },
    );
    act(() => result.current.handleAddNote(12));

    const waiting = persistableDraft({
      startVerse: 12,
      text: "from the phone",
    });
    rerender({ chapterDrafts: [waiting], ready: true });

    const slot = result.current.openEditors.get("new:12:12");
    expect(slot?.kind === "new" && slot.draftClientKey).not.toBe(
      waiting.clientKey,
    );
  });

  it("keeps an auto-opened editor as a draft when this device typed (F23)", () => {
    const draft = persistableDraft({
      startVerse: 22,
      text: "shared",
    });
    writeLocalDraft(USER, {
      clientKey: draft.clientKey,
      body: createPlainTextNoteBody("typed on B"),
      tags: [],
      verseRef: draft.verseRef,
      updatedAt: 20,
      synced: false,
    });
    const { result, rerender, onSaveNewNote } = renderSyncedChapter(draft);

    expect(result.current.openEditors.get("new:22:22")?.kind).toBe("new");

    const saved = noteOn("note-done-22", draft.verseRef, "shared");
    rerender({
      chapterDrafts: [],
      singleVerseNotes: new Map([[22, [saved]]]),
    });

    expect(result.current.openEditors.get("new:22:22")?.kind).toBe("new");
    expect(onSaveNewNote).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(draft.clientKey)).toBe(false);
    expect(readLocalDraft(USER, draft.clientKey)?.synced).toBe(false);
    clearLocalDraft(USER, draft.clientKey);
  });

  it("keeps an auto-opened editor when this device typed and the copy already synced (F23)", () => {
    const draft = persistableDraft({
      startVerse: 23,
      text: "shared",
    });
    const typed = persistableDraft({
      startVerse: 23,
      text: "Btyped",
      updatedAt: 20,
    });
    writeLocalDraft(USER, {
      clientKey: draft.clientKey,
      body: createPlainTextNoteBody("Btyped"),
      tags: [],
      verseRef: draft.verseRef,
      updatedAt: 20,
      synced: true,
    });
    const { result, rerender, onSaveNewNote } = renderSyncedChapter(draft);

    expect(result.current.openEditors.get("new:23:23")?.kind).toBe("new");

    const saved = noteOn("note-done-23", draft.verseRef, "shared");
    rerender({
      chapterDrafts: [typed],
      singleVerseNotes: new Map([[23, [saved]]]),
    });

    expect(result.current.openEditors.get("new:23:23")?.kind).toBe("new");
    expect(onSaveNewNote).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(draft.clientKey)).toBe(false);
    expect(readLocalDraft(USER, draft.clientKey)?.synced).toBe(true);
    expect(readLocalDraft(USER, draft.clientKey)?.body).toEqual(
      createPlainTextNoteBody("Btyped"),
    );
    clearLocalDraft(USER, draft.clientKey);
  });

  it("does not restore a range draft when tapping a covered interior verse", () => {
    const range = persistableDraft({
      book: "John",
      startVerse: 8,
      endVerse: 10,
      text: "range stays",
    });
    const { result } = renderUiState({
      book: "John",
      chapter: 1,
      chapterDrafts: [range],
    });

    act(() => {
      result.current.cancelEditor("new:8:10");
    });
    act(() => {
      result.current.handleAddNote(9);
    });

    const slot = result.current.openEditors.get("new:9:9");
    expect(slot?.kind).toBe("new");
    if (slot?.kind !== "new") return;
    expect(slot.snapshot).toBeUndefined();
    expect(slot.verseRef).toEqual(johnRef(9));
    expect(result.current.openEditors.has("new:8:10")).toBe(false);
  });

  it("does not pick up a chapter draft when starting a verse 1 note", () => {
    const chapter = persistableDraft({
      book: "John",
      editorKey: "chapter",
      startVerse: 1,
      text: "chapter thought",
    });
    chapter.verseRef = { ...chapter.verseRef, scope: "chapter" };
    const { result } = renderUiState({
      book: "John",
      chapter: 1,
      chapterDrafts: [chapter],
      chapterDraftsReady: true,
    });

    expect(result.current.openEditors.size).toBe(0);

    act(() => {
      result.current.handleAddNote(1);
    });

    const slot = result.current.openEditors.get("new:1:1");
    expect(slot?.kind).toBe("new");
    if (slot?.kind !== "new") return;
    expect(slot.snapshot).toBeUndefined();
    expect(slot.draftClientKey).toBe(newDraftClientKey("John", 1, "new:1:1"));
    expect(slot.verseRef.scope).toBeUndefined();
  });
});
