import { useCallback, useEffect, useRef } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { PersistableDraft } from "@/lib/note-draft";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { targetToFocus } from "./focus-target";
import {
  editEditorKey,
  focusEditors,
  type EditComposerAtAnchor,
  type EditorSlot,
  type FocusTarget,
  type NewDraftAtAnchor,
  type NewDraftSnapshot,
  type SavedEditOverride,
} from "./passage-note-editors";
import type { ExpandedPassageRange, VerseSpan } from "./passage-note-groups";
import { useActiveTarget } from "./use-active-target";
import {
  useNoteEditing,
  type SaveEditNote,
  type SaveNewNote,
} from "./use-note-editing";
import { useNoteEditors } from "./use-note-editors";
import { useNoteVisibility } from "./use-note-visibility";
import { useOutsideClick } from "./use-outside-click";
import { usePassageDraftSync } from "./use-passage-draft-sync";
import { usePassagePointer } from "./use-passage-pointer";

export {
  editorKey,
  type EditComposerAtAnchor,
  type EditorSlot,
  type FocusTarget,
  type NewDraftAtAnchor,
  type NewDraftSnapshot,
  type SavedEditOverride,
} from "./passage-note-editors";

interface UsePassageNotesUiStateOptions {
  book: string;
  chapter: number;
  isFocusMode: boolean;
  /**
   * Open the note groups in this verse span once notes load (arriving from a
   * search result). Skipped in focus mode, which shows one group at a time.
   */
  openNotesInRange?: { startVerse: number; endVerse: number } | null;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  verseToPassageAnchor: Map<number, number>;
  onSaveNewNote: SaveNewNote;
  onSaveEditNote: SaveEditNote;
  onDeleteNote: (noteId: Id<"notes">) => Promise<void>;
  chapterDrafts?: PersistableDraft[];
  /** Server draft query has returned. Until then, keep opening as rows arrive. */
  chapterDraftsReady?: boolean;
  /** Server notes query has returned. F22 waits for this baseline. */
  chapterNotesReady?: boolean;
  userId?: string | null;
}

export interface PassageNotesUiState {
  selectedVerses: Set<number>;
  passageDraftVerses: Set<number>;
  expandedPassageRanges: ExpandedPassageRange[];
  hasDirtyEditors: boolean;
  notifyEditorDirty: (key: string, isDirty: boolean) => void;
  hoveredSingleBubble: number | null;
  hoveredPassageBubble: number | null;
  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  /** Every note group in the chapter is open (and there is at least one). */
  areAllNotesExpanded: boolean;
  /** Open every note group in the chapter, as if each were clicked. */
  expandAllNotes: () => void;
  /** Open every note group between two verses (drag or shift-click). */
  openNotesInSpan: (fromVerse: number, toVerse: number) => void;
  openEditors: ReadonlyMap<string, EditorSlot>;
  currentFocusTarget: FocusTarget | null;
  editingNoteIds: Set<Id<"notes">>;
  newDraftsByAnchor: Map<number, NewDraftAtAnchor[]>;
  editComposersByAnchor: Map<number, EditComposerAtAnchor[]>;
  savedEditOverrides: Map<Id<"notes">, SavedEditOverride>;
  retargetingEditorKey: string | null;
  inPlaceRetargetActive: boolean;
  isPassageSelection: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isDragging: boolean;
  isInSelection: (verseNumber: number) => boolean;
  handleVerseMouseDown: (verseNumber: number) => void;
  handleMouseEnter: (verseNumber: number) => void;
  handleMouseUp: () => void;
  handleSingleBubbleMouseEnter: (verseNumber: number) => void;
  handleSingleBubbleMouseLeave: () => void;
  handlePassageBubbleMouseEnter: (verseNumber: number) => void;
  handlePassageBubbleMouseLeave: () => void;
  handleAddNote: (verseNumber: number) => void;
  handleSaveNew: (
    verseRef: VerseRef,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  retargetNewDraft: (
    editorKey: string,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  retargetEditNote: (
    noteId: Id<"notes">,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  handleSaveEdit: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  handleDelete: (noteId: Id<"notes">) => Promise<void>;
  handleNoteDeleteCleanup: (
    noteId: Id<"notes">,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  /** Close every open note group and editor, and clear the selection. */
  closeNotesAndEditors: () => void;
  /** What Esc does: clear the selection and open notes, keeping any draft. */
  requestClearSelection: () => void;
  cancelEditor: (key: string) => void;
  openVerseNotes: (verseNumber: number) => void;
  closeVerseNotes: (verseNumber: number) => void;
  openPassageNotes: (verseNumber: number) => void;
  closePassageNotes: (verseNumber: number) => void;
  closeNotesInSpan: (span: VerseSpan) => void;
  startEditingNote: (
    noteId: Id<"notes">,
    verseRef: VerseRef,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  startCreatingPassageNote: (verseRef: VerseRef) => void;
  handleEditorFocus: (key: string) => void;
  normalizeForFocusMode: () => void;
  /** Close every open note group and clear the selection. Editors stay open. */
  collapseAllNotes: () => void;
}

/**
 * Which notes, editors and verses are open or selected in the reader. Each
 * part has its own hook; this connects them, and holds what needs several at
 * once: closing everything, and Focus mode turning on.
 */
export function usePassageNotesUiState({
  book,
  chapter,
  isFocusMode,
  openNotesInRange = null,
  singleVerseNotes,
  passageNotesByAnchor,
  verseToPassageAnchor,
  onSaveNewNote,
  onSaveEditNote,
  onDeleteNote,
  chapterDrafts,
  chapterDraftsReady,
  chapterNotesReady = true,
  userId,
}: UsePassageNotesUiStateOptions): PassageNotesUiState {
  const containerRef = useRef<HTMLDivElement>(null);

  const activeTarget = useActiveTarget();
  const {
    activeEditorKeyRef,
    lastActiveTargetRef,
    markTargetActive,
    forgetActiveTarget,
  } = activeTarget;

  const noteEditors = useNoteEditors({
    chapterDrafts,
    chapterDraftsReady,
    activeTarget,
  });
  const { openEditors, editorsRef, dispatchEditors, removeEditor } =
    noteEditors;

  const visibility = useNoteVisibility({
    isFocusMode,
    openNotesInRange,
    chapterNotesReady,
    singleVerseNotes,
    passageNotesByAnchor,
    noteEditors,
  });
  const {
    viewSelectedVerses,
    openVerseKeys,
    openPassageKeys,
    setIsPassageSelection,
    closeAllNotes,
    closePassageNotes,
    closeVerseNotes,
    openGroups,
    showOnlyTarget,
  } = visibility;

  const closeNotesKeepingDirtyEditors = useCallback(() => {
    closeAllNotes();
    dispatchEditors({ type: "keepDirty" });
  }, [closeAllNotes, dispatchEditors]);
  const skipNextOutsideClick = useOutsideClick(closeNotesKeepingDirtyEditors);

  const pointer = usePassagePointer({
    book,
    chapter,
    isFocusMode,
    singleVerseNotes,
    passageNotesByAnchor,
    verseToPassageAnchor,
    activeTarget,
    noteEditors,
    visibility,
    skipNextOutsideClick,
  });
  const {
    selectionStart,
    selectionEnd,
    clearSelection,
    handleSingleBubbleMouseLeave,
    handlePassageBubbleMouseLeave,
  } = pointer;

  const editing = useNoteEditing({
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
  });

  // A draft saved as a note on another device: same teardown as cancel,
  // then show its note group instead.
  const reopenNoteGroups = useCallback(
    (verseRefs: VerseRef[]) => {
      const anchorsWhere = (isRange: boolean) =>
        verseRefs
          .filter((ref) => (ref.startVerse !== ref.endVerse) === isRange)
          .map((ref) => ref.startVerse);
      openGroups({ verses: anchorsWhere(false), anchors: anchorsWhere(true) });
    },
    [openGroups],
  );

  usePassageDraftSync({
    book,
    chapter,
    chapterDrafts,
    draftsQueryReady: chapterDraftsReady ?? chapterDrafts !== undefined,
    chapterNotesReady,
    singleVerseNotes,
    passageNotesByAnchor,
    userId,
    editorsRef,
    dispatch: dispatchEditors,
    onRemoteDone: reopenNoteGroups,
    closeRemoteEditor: editing.cancelEditor,
  });

  const collapseAllNotes = useCallback(() => {
    closeAllNotes();
    clearSelection();
  }, [clearSelection, closeAllNotes]);

  const closeNotesAndEditors = useCallback(() => {
    forgetActiveTarget();
    dispatchEditors({ type: "closeAll" });
    collapseAllNotes();
  }, [collapseAllNotes, dispatchEditors, forgetActiveTarget]);

  useEffect(() => {
    function handleEscapeKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (
        openVerseKeys.size === 0 &&
        openPassageKeys.size === 0 &&
        openEditors.size === 0 &&
        viewSelectedVerses.size === 0
      ) {
        return;
      }
      closeNotesAndEditors();
    }

    document.addEventListener("keydown", handleEscapeKey);
    return () => document.removeEventListener("keydown", handleEscapeKey);
  }, [
    closeNotesAndEditors,
    openPassageKeys,
    openVerseKeys,
    openEditors,
    viewSelectedVerses,
  ]);

  const handleNoteDeleteCleanup = useCallback(
    (noteId: Id<"notes">, verseNumber: number, isPassage: boolean) => {
      removeEditor(editEditorKey(noteId));
      clearSelection();
      handleSingleBubbleMouseLeave();
      handlePassageBubbleMouseLeave();
      setIsPassageSelection(false);
      if (isPassage) {
        closePassageNotes(verseNumber);
      } else {
        closeVerseNotes(verseNumber);
      }
    },
    [
      clearSelection,
      closePassageNotes,
      closeVerseNotes,
      handlePassageBubbleMouseLeave,
      handleSingleBubbleMouseLeave,
      removeEditor,
      setIsPassageSelection,
    ],
  );

  const normalizeForFocusMode = useCallback(() => {
    const activeEditorKey = activeEditorKeyRef.current;
    const target = targetToFocus({
      activeEditor: activeEditorKey
        ? editorsRef.current.editors.get(activeEditorKey)
        : undefined,
      selection:
        selectionStart !== null && selectionEnd !== null
          ? {
              startVerse: Math.min(selectionStart, selectionEnd),
              endVerse: Math.max(selectionStart, selectionEnd),
            }
          : null,
      lastActiveTarget: lastActiveTargetRef.current,
      openEditors,
      openVerseKeys,
      openPassageKeys,
      verseToPassageAnchor,
      passageNotesByAnchor,
    });
    if (!target) return;

    const { editors: nextEditors } = focusEditors(editorsRef.current, target);
    if (activeEditorKey && !nextEditors.has(activeEditorKey)) {
      activeEditorKeyRef.current = null;
    }
    markTargetActive(target);
    dispatchEditors({ type: "focusOn", target });
    showOnlyTarget(target);
  }, [
    activeEditorKeyRef,
    dispatchEditors,
    editorsRef,
    lastActiveTargetRef,
    markTargetActive,
    openEditors,
    openPassageKeys,
    openVerseKeys,
    passageNotesByAnchor,
    selectionEnd,
    selectionStart,
    showOnlyTarget,
    verseToPassageAnchor,
  ]);

  return {
    currentFocusTarget: activeTarget.currentFocusTarget,

    openEditors,
    editingNoteIds: noteEditors.editingNoteIds,
    passageDraftVerses: noteEditors.passageDraftVerses,
    newDraftsByAnchor: noteEditors.newDraftsByAnchor,
    editComposersByAnchor: noteEditors.editComposersByAnchor,
    savedEditOverrides: noteEditors.savedEditOverrides,
    hasDirtyEditors: noteEditors.hasDirtyEditors,
    retargetingEditorKey: noteEditors.retargetingEditorKey,
    inPlaceRetargetActive: noteEditors.inPlaceRetargetActive,
    notifyEditorDirty: noteEditors.notifyEditorDirty,
    handleEditorFocus: noteEditors.handleEditorFocus,

    selectedVerses: visibility.selectedVerses,
    isPassageSelection: visibility.isPassageSelection,
    openVerseKeys,
    openPassageKeys,
    expandedPassageRanges: visibility.expandedPassageRanges,
    areAllNotesExpanded: visibility.areAllNotesExpanded,
    expandAllNotes: visibility.expandAllNotes,
    openNotesInSpan: visibility.openNotesInSpan,
    closeNotesInSpan: visibility.closeNotesInSpan,
    closePassageNotes,
    closeVerseNotes,

    containerRef,
    hoveredSingleBubble: pointer.hoveredSingleBubble,
    hoveredPassageBubble: pointer.hoveredPassageBubble,
    handleSingleBubbleMouseEnter: pointer.handleSingleBubbleMouseEnter,
    handleSingleBubbleMouseLeave,
    handlePassageBubbleMouseEnter: pointer.handlePassageBubbleMouseEnter,
    handlePassageBubbleMouseLeave,
    isDragging: pointer.isDragging,
    isInSelection: pointer.isInSelection,
    handleVerseMouseDown: pointer.handleVerseMouseDown,
    handleMouseEnter: pointer.handleMouseEnter,
    handleMouseUp: pointer.handleMouseUp,
    openVerseNotes: pointer.openVerseNotes,
    openPassageNotes: pointer.openPassageNotes,

    ...editing,
    handleDelete: onDeleteNote,
    handleNoteDeleteCleanup,

    closeNotesAndEditors,
    requestClearSelection: closeNotesAndEditors,
    collapseAllNotes,
    normalizeForFocusMode,
  };
}
