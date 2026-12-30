import { useCallback } from "react";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import { getChapterVerseCount } from "@/lib/bible-verse-counts";
import { logInteraction } from "@/lib/dev-log";
import {
  editDraftClientKey,
  editDraftHasChanges,
  snapshotFromDraft,
  type PersistableDraft,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  createPassageTarget,
  createVerseTarget,
  targetFromVerseRef,
} from "./focus-target";
import {
  editEditorKey,
  findNewDraftKey,
  verseRefsMatch,
  type NewDraftSnapshot,
} from "./passage-note-editors";
import { withVerseOpen } from "./passage-note-groups";
import type { ActiveTarget } from "./use-active-target";
import { getVerseRefLogDetails, type NoteEditors } from "./use-note-editors";
import type { NoteVisibility } from "./use-note-visibility";

export type SaveNewNote = (
  verseRef: VerseRef,
  body: NoteBody,
  tags: string[],
) => Promise<void>;

export type SaveEditNote = (
  noteId: Id<"notes">,
  body: NoteBody,
  tags: string[],
  /** Only when the note moved to other verses. */
  verseRef?: VerseRef,
) => Promise<void>;

function findSavedNote(
  noteId: Id<"notes">,
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): NoteWithRef | undefined {
  for (const notes of singleVerseNotes.values()) {
    const note = notes.find((entry) => entry.noteId === noteId);
    if (note) return note;
  }
  for (const notes of passageNotesByAnchor.values()) {
    const note = notes.find((entry) => entry.noteId === noteId);
    if (note) return note;
  }
  return undefined;
}

function baselineFromNote(
  note: NoteWithRef | undefined,
  verseRef: VerseRef,
): SavedNoteBaseline {
  if (!note) {
    return { content: "", tags: [], verseRef };
  }
  return {
    content: note.content,
    ...(note.body ? { body: note.body } : {}),
    tags: note.tags,
    verseRef: note.verseRef,
  };
}

function matchingEditDraft(
  drafts: PersistableDraft[] | undefined,
  noteId: Id<"notes">,
): PersistableDraft | undefined {
  if (!drafts) return undefined;
  const key = editDraftClientKey(noteId);
  return drafts.find(
    (draft) => draft.noteId === noteId || draft.clientKey === key,
  );
}

/** Starting, editing, moving, saving and cancelling a note on the chapter. */
export function useNoteEditing({
  book,
  chapter,
  isFocusMode,
  singleVerseNotes,
  passageNotesByAnchor,
  onSaveNewNote,
  onSaveEditNote,
  activeTarget,
  noteEditors,
  visibility,
}: {
  book: string;
  chapter: number;
  isFocusMode: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  onSaveNewNote: SaveNewNote;
  onSaveEditNote: SaveEditNote;
  activeTarget: ActiveTarget;
  noteEditors: NoteEditors;
  visibility: NoteVisibility;
}) {
  const { clearActiveEditorFocus, markTargetActive } = activeTarget;
  const {
    editorsRef,
    chapterDraftsRef,
    dispatchEditors,
    addNewDraft,
    removeEditor,
  } = noteEditors;
  const {
    openPassageKeys,
    setViewSelectedVerses,
    setOpenVerseKeys,
    setOpenPassageKeys,
    setIsPassageSelection,
    blockAt,
    getSelectedVersesForPassageAnchor,
    closePassagesIntersectingRange,
    showEditorAtRange,
    clearCancelledDraftSelection,
  } = visibility;

  const handleAddNote = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      markTargetActive(createVerseTarget(verseNumber));
      if (isFocusMode) {
        setOpenPassageKeys(new Set());
      }
      addNewDraft({
        book,
        chapter,
        startVerse: verseNumber,
        endVerse: verseNumber,
      });
      const existingNotes = singleVerseNotes.get(verseNumber) ?? [];
      if (existingNotes.length > 0) {
        if (isFocusMode) {
          setOpenVerseKeys(new Set([verseNumber]));
        } else {
          setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
        }
      } else if (isFocusMode) {
        setOpenVerseKeys(new Set());
      }
      setViewSelectedVerses(
        isFocusMode
          ? new Set([verseNumber])
          : (prev) => new Set(prev).add(verseNumber),
      );
      setIsPassageSelection(false);
    },
    [
      addNewDraft,
      book,
      chapter,
      clearActiveEditorFocus,
      isFocusMode,
      markTargetActive,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
      singleVerseNotes,
    ],
  );

  const startCreatingPassageNote = useCallback(
    (verseRef: VerseRef) => {
      clearActiveEditorFocus();
      markTargetActive(targetFromVerseRef(verseRef));
      addNewDraft(verseRef);
      setIsPassageSelection(true);
      if (verseRef.startVerse !== verseRef.endVerse) {
        closePassagesIntersectingRange(verseRef.startVerse, verseRef.endVerse);
      }
    },
    [
      addNewDraft,
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      markTargetActive,
      setIsPassageSelection,
    ],
  );

  const startEditingNote = useCallback(
    (
      noteId: Id<"notes">,
      verseRef: VerseRef,
      verseNumber: number,
      isPassage: boolean,
    ) => {
      const key = editEditorKey(noteId);
      if (editorsRef.current.editors.has(key)) return;
      clearActiveEditorFocus();
      const persisted = matchingEditDraft(chapterDraftsRef.current, noteId);
      // The unfinished draft may have moved to another range.
      const movedRef =
        persisted && !verseRefsMatch(persisted.verseRef, verseRef)
          ? persisted.verseRef
          : null;
      markTargetActive(
        movedRef
          ? targetFromVerseRef(movedRef)
          : isPassage
            ? createPassageTarget(
                verseNumber,
                verseRef.startVerse,
                verseRef.endVerse,
              )
            : createVerseTarget(verseNumber),
      );
      logInteraction("notes", "editor-opened", {
        mode: "edit",
        noteId,
        ...getVerseRefLogDetails(verseRef),
        isPassage,
      });
      const savedBaseline = baselineFromNote(
        findSavedNote(noteId, singleVerseNotes, passageNotesByAnchor),
        verseRef,
      );
      dispatchEditors({
        type: "openEdit",
        slot: {
          kind: "edit",
          noteId,
          verseRef: persisted?.verseRef ?? verseRef,
          originalVerseRef: verseRef,
          snapshot: persisted ? snapshotFromDraft(persisted) : undefined,
          savedBaseline,
        },
        dirty:
          persisted !== undefined &&
          editDraftHasChanges(persisted, savedBaseline),
      });
      if (movedRef) {
        showEditorAtRange(noteId, verseRef, movedRef);
      } else if (isPassage) {
        if (!openPassageKeys.has(verseNumber)) {
          closePassagesIntersectingRange(
            verseRef.startVerse,
            verseRef.endVerse,
          );
        }
        setOpenPassageKeys((prev) => new Set(prev).add(verseNumber));
        const passageVerses = getSelectedVersesForPassageAnchor(verseNumber);
        setViewSelectedVerses((prev) => new Set([...prev, ...passageVerses]));
        setIsPassageSelection(true);
      } else {
        setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
        setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
        setIsPassageSelection(false);
      }
    },
    [
      chapterDraftsRef,
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      dispatchEditors,
      editorsRef,
      getSelectedVersesForPassageAnchor,
      markTargetActive,
      openPassageKeys,
      passageNotesByAnchor,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
      showEditorAtRange,
      singleVerseNotes,
    ],
  );

  const retargetOpenEditor = useCallback(
    (key: string, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      const slot = editorsRef.current.editors.get(key);
      if (!slot) return;
      if (verseRefsMatch(slot.verseRef, nextRef)) return;

      markTargetActive(targetFromVerseRef(nextRef));
      dispatchEditors({ type: "retarget", key, nextRef, snapshot });
      showEditorAtRange(
        slot.kind === "edit" ? slot.noteId : undefined,
        slot.verseRef,
        nextRef,
      );
    },
    [dispatchEditors, editorsRef, markTargetActive, showEditorAtRange],
  );

  const retargetNewDraft = useCallback(
    (key: string, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      const slot = editorsRef.current.editors.get(key);
      if (!slot || slot.kind !== "new") return;
      retargetOpenEditor(key, nextRef, snapshot);
    },
    [editorsRef, retargetOpenEditor],
  );

  const retargetEditNote = useCallback(
    (noteId: Id<"notes">, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      retargetOpenEditor(editEditorKey(noteId), nextRef, snapshot);
    },
    [retargetOpenEditor],
  );

  const handleSaveNew = useCallback(
    async (verseRef: VerseRef, body: NoteBody, tags: string[]) => {
      await onSaveNewNote(verseRef, body, tags);
      const slotKey = findNewDraftKey(editorsRef.current.editors, verseRef);
      if (slotKey) removeEditor(slotKey);
      if (verseRef.startVerse !== verseRef.endVerse) {
        if (isFocusMode) {
          setOpenPassageKeys(new Set([verseRef.startVerse]));
          setOpenVerseKeys(new Set());
        } else {
          closePassagesIntersectingRange(
            verseRef.startVerse,
            verseRef.endVerse,
          );
          setOpenPassageKeys((prev) => new Set(prev).add(verseRef.startVerse));
        }
      } else {
        if (isFocusMode) {
          const nextVerse = verseRef.startVerse + 1;
          const chapterVerseCount = getChapterVerseCount(book, chapter);
          if (chapterVerseCount !== null && nextVerse <= chapterVerseCount) {
            handleAddNote(nextVerse);
            return;
          }
          setOpenVerseKeys(new Set([verseRef.startVerse]));
          setOpenPassageKeys(new Set());
          setViewSelectedVerses(new Set([verseRef.startVerse]));
          setIsPassageSelection(false);
        } else {
          const verse = verseRef.startVerse;
          setOpenVerseKeys((prev) =>
            withVerseOpen(prev, verse, blockAt(verse)),
          );
        }
      }
    },
    [
      blockAt,
      book,
      chapter,
      closePassagesIntersectingRange,
      editorsRef,
      handleAddNote,
      isFocusMode,
      onSaveNewNote,
      removeEditor,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
    ],
  );

  const handleSaveEdit = useCallback(
    async (noteId: Id<"notes">, body: NoteBody, tags: string[]) => {
      const slot = editorsRef.current.editors.get(editEditorKey(noteId));
      const verseRef =
        slot?.kind === "edit" &&
        !verseRefsMatch(slot.verseRef, slot.originalVerseRef)
          ? slot.verseRef
          : undefined;
      await onSaveEditNote(noteId, body, tags, verseRef);
      removeEditor(editEditorKey(noteId));
    },
    [editorsRef, onSaveEditNote, removeEditor],
  );

  const cancelEditor = useCallback(
    (key: string) => {
      const slot = editorsRef.current.editors.get(key);
      if (slot) {
        logInteraction("notes", "editor-cancelled", {
          mode: slot.kind === "new" ? "create" : "edit",
          noteId: slot.kind === "edit" ? slot.noteId : undefined,
          ...getVerseRefLogDetails(slot.verseRef),
        });
      }
      removeEditor(key);
      if (slot?.kind === "new") clearCancelledDraftSelection(slot.verseRef);
    },
    [clearCancelledDraftSelection, editorsRef, removeEditor],
  );

  return {
    handleAddNote,
    startCreatingPassageNote,
    startEditingNote,
    retargetNewDraft,
    retargetEditNote,
    handleSaveNew,
    handleSaveEdit,
    cancelEditor,
  };
}
