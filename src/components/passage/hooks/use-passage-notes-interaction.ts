import { useCallback, useEffect, useMemo } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  applyNoteLocationOverrides,
  type NoteWithRef,
} from "@/components/notes/model/note-model";
import type { PersistableDraft } from "@/lib/note-draft";
import { useChapterNotesData } from "./use-chapter-notes-data";
import {
  useChapterNotesPanel,
  type ChapterNotesPanelState,
} from "./use-chapter-notes-panel";
import {
  usePassageNotesUiState,
  type EditorSlot,
  type FocusTarget,
  type NewDraftAtAnchor,
  type NewDraftSnapshot,
  type EditComposerAtAnchor,
  type SavedEditOverride,
} from "./use-passage-notes-ui-state";
import type { ExpandedPassageRange, VerseSpan } from "./passage-note-groups";

const CHAPTER_NOTES_DIRTY_KEY = "chapter-notes";
const EMPTY_CHAPTER_DRAFTS: PersistableDraft[] = [];

export interface PassageNotesInteraction {
  selectedVerses: Set<number>;
  passageDraftVerses: Set<number>;
  expandedPassageRanges: ExpandedPassageRange[];
  hasDirtyEditors: boolean;
  notifyEditorDirty: (key: string, isDirty: boolean) => void;
  hoveredVerse: number | null;
  hoveredSingleBubble: number | null;
  hoveredPassageBubble: number | null;
  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  areAllNotesExpanded: boolean;
  expandAllNotes: () => void;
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

  chapterScopedNotes: NoteWithRef[];
  chapterNotesPanel: ChapterNotesPanelState;
  chapterDrafts: PersistableDraft[];
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  verseToPassageAnchor: Map<number, number>;

  containerRef: React.RefObject<HTMLDivElement | null>;
  isDragging: boolean;
  isInSelection: (verseNumber: number) => boolean;

  handleVerseMouseDown: (verseNumber: number) => void;
  handleMouseEnter: (verseNumber: number) => void;
  handleMouseLeave: () => void;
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
  handleClickAway: () => void;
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
  collapseAllNotes: () => void;
}

export function usePassageNotesInteraction(
  book: string,
  chapter: number,
  options?: {
    isFocusMode?: boolean;
    openNotesInRange?: { startVerse: number; endVerse: number } | null;
  },
): PassageNotesInteraction {
  const isFocusMode = options?.isFocusMode ?? false;
  const openNotesInRange = options?.openNotesInRange ?? null;
  const {
    chapterScopedNotes,
    singleVerseNotes,
    passageNotesByAnchor,
    verseToPassageAnchor,
    saveNewNote,
    saveEditedNote,
    deleteNote,
    chapterDrafts,
    chapterDraftsReady,
    chapterNotesReady,
    userId,
  } = useChapterNotesData(book, chapter);

  const uiState = usePassageNotesUiState({
    book,
    chapter,
    isFocusMode,
    openNotesInRange,
    singleVerseNotes,
    passageNotesByAnchor,
    verseToPassageAnchor,
    onSaveNewNote: saveNewNote,
    onSaveEditNote: saveEditedNote,
    onDeleteNote: deleteNote,
    chapterDrafts,
    chapterDraftsReady,
    chapterNotesReady,
    userId,
  });

  const locationOverrides = useMemo(() => {
    const overrides = new Map<Id<"notes">, VerseRef>();
    for (const slot of uiState.openEditors.values()) {
      if (slot.kind !== "edit") continue;
      overrides.set(slot.noteId, slot.verseRef);
    }
    return overrides;
  }, [uiState.openEditors]);

  const resolvedNoteLocations = useMemo(
    () =>
      applyNoteLocationOverrides(
        singleVerseNotes,
        passageNotesByAnchor,
        verseToPassageAnchor,
        locationOverrides,
      ),
    [
      locationOverrides,
      passageNotesByAnchor,
      singleVerseNotes,
      verseToPassageAnchor,
    ],
  );

  const chapterNotesPanel = useChapterNotesPanel({
    book,
    chapter,
    notes: chapterScopedNotes,
    onSaveNew: saveNewNote,
    onSaveEdit: saveEditedNote,
    onDelete: deleteNote,
    chapterDrafts,
    chapterDraftsReady,
    chapterNotesReady,
    userId,
  });

  const { notifyEditorDirty, handleClickAway: baseClickAway } = uiState;
  const {
    dirty: chapterNotesDirty,
    overlayOpen: chapterOverlayOpen,
    drafting: chapterDrafting,
    editingId: chapterEditingId,
    closePanel: closeChapterPanel,
    cancelDraft: cancelChapterDraft,
    cancelEdit: cancelChapterEdit,
  } = chapterNotesPanel;

  // Fold chapter-note editor dirtiness into the shared dirty set.
  useEffect(() => {
    notifyEditorDirty(CHAPTER_NOTES_DIRTY_KEY, chapterNotesDirty);
  }, [chapterNotesDirty, notifyEditorDirty]);

  const handleClickAway = useCallback(() => {
    closeChapterPanel();
    baseClickAway();
  }, [baseClickAway, closeChapterPanel]);

  // Escape closes the chapter overlay when no verse note UI is open.
  useEffect(() => {
    function handleEscapeKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (!chapterOverlayOpen) return;
      const verseUiOpen =
        uiState.openVerseKeys.size > 0 ||
        uiState.openPassageKeys.size > 0 ||
        uiState.openEditors.size > 0 ||
        uiState.selectedVerses.size > 0;
      if (verseUiOpen) return;
      // Match NoteEditor Cancel: drop in-progress draft/edit first.
      if (chapterDrafting) {
        cancelChapterDraft();
        return;
      }
      if (chapterEditingId) {
        cancelChapterEdit();
        return;
      }
      closeChapterPanel();
    }

    document.addEventListener("keydown", handleEscapeKey);
    return () => document.removeEventListener("keydown", handleEscapeKey);
  }, [
    cancelChapterDraft,
    cancelChapterEdit,
    chapterDrafting,
    chapterEditingId,
    chapterOverlayOpen,
    closeChapterPanel,
    uiState.openEditors.size,
    uiState.openPassageKeys.size,
    uiState.openVerseKeys.size,
    uiState.selectedVerses.size,
  ]);

  // Click away closes chapter overlay (same spirit as verse notes: keep dirty).
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (!chapterOverlayOpen) return;

      const path = event.composedPath();
      const insideNoteChrome = path.some(
        (node) =>
          node instanceof Element &&
          (node.matches("[data-note-surface]") ||
            node.matches("[data-note-trigger]")),
      );
      if (insideNoteChrome) return;

      const insideExempt = path.some(
        (node) =>
          node instanceof Element &&
          node.matches("[data-passage-dismiss-exempt]"),
      );
      if (insideExempt) return;

      const textSelection = window.getSelection();
      if (textSelection && !textSelection.isCollapsed) return;

      if (chapterNotesDirty) return;

      if (chapterDrafting) {
        cancelChapterDraft();
        return;
      }
      if (chapterEditingId) {
        cancelChapterEdit();
      }
      closeChapterPanel();
    }

    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [
    cancelChapterDraft,
    cancelChapterEdit,
    chapterDrafting,
    chapterEditingId,
    chapterNotesDirty,
    chapterOverlayOpen,
    closeChapterPanel,
  ]);

  const hasDirtyEditors = uiState.hasDirtyEditors || chapterNotesDirty;

  return {
    ...uiState,
    hasDirtyEditors,
    handleClickAway,
    chapterScopedNotes,
    chapterNotesPanel,
    chapterDrafts: chapterDrafts ?? EMPTY_CHAPTER_DRAFTS,
    singleVerseNotes: resolvedNoteLocations.singleVerseNotes,
    passageNotesByAnchor: resolvedNoteLocations.passageNotesByAnchor,
    verseToPassageAnchor: resolvedNoteLocations.verseToPassageAnchor,
  };
}
