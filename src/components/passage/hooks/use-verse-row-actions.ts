import { useStableActions } from "@/hooks/use-stable-actions";
import type { PassageNotesInteraction } from "./use-passage-notes-interaction";

/** Reader actions that don't come from the notes hook. */
interface ChapterActions {
  handleCreateHighlight: (
    verse: number,
    startOffset: number,
    endOffset: number,
    color: string,
  ) => void;
  handleDeleteHighlight: (highlightId: string) => void;
  handleRecolorHighlight: (highlightId: string, color: string) => void;
  handleSavedPassageHoverEnter: (startVerse: number, endVerse: number) => void;
  handleSavedPassageHoverLeave: () => void;
  /** Heart or unheart a verse range. */
  handleToggleSaved: (startVerse: number, endVerse: number) => void;
}

/** Changing an open editor's verse range. Its editor offers it only if set. */
type RetargetActions = Pick<
  PassageNotesInteraction,
  "retargetNewDraft" | "retargetEditNote"
>;

type NoteActions = Pick<
  PassageNotesInteraction,
  // Selecting and hovering verses
  | "handleVerseMouseDown"
  | "handleMouseEnter"
  | "handleMouseLeave"
  | "handleSingleBubbleMouseEnter"
  | "handleSingleBubbleMouseLeave"
  | "handlePassageBubbleMouseEnter"
  | "handlePassageBubbleMouseLeave"
  // Opening and closing saved notes
  | "openVerseNotes"
  | "closeVerseNotes"
  | "openPassageNotes"
  | "closePassageNotes"
  // Starting, saving and leaving an editor
  | "handleAddNote"
  | "startCreatingPassageNote"
  | "startEditingNote"
  | "handleSaveNew"
  | "handleSaveEdit"
  | "cancelEditor"
  | "notifyEditorDirty"
  | "handleEditorFocus"
  // Deleting a saved note
  | "handleDelete"
  | "handleNoteDeleteCleanup"
>;

/**
 * Everything a verse row can ask the reader to do. Each action has the name it
 * has where it is defined, so searching for that name finds both ends.
 */
export type VerseRowActions = NoteActions &
  ChapterActions &
  Partial<RetargetActions>;

/** The rows' actions, as one object that is the same on every render. */
export function useVerseRowActions(
  notes: PassageNotesInteraction,
  chapterActions: ChapterActions,
): VerseRowActions {
  return useStableActions<NoteActions & RetargetActions & ChapterActions>({
    handleVerseMouseDown: notes.handleVerseMouseDown,
    handleMouseEnter: notes.handleMouseEnter,
    handleMouseLeave: notes.handleMouseLeave,
    handleSingleBubbleMouseEnter: notes.handleSingleBubbleMouseEnter,
    handleSingleBubbleMouseLeave: notes.handleSingleBubbleMouseLeave,
    handlePassageBubbleMouseEnter: notes.handlePassageBubbleMouseEnter,
    handlePassageBubbleMouseLeave: notes.handlePassageBubbleMouseLeave,
    openVerseNotes: notes.openVerseNotes,
    closeVerseNotes: notes.closeVerseNotes,
    openPassageNotes: notes.openPassageNotes,
    closePassageNotes: notes.closePassageNotes,
    handleAddNote: notes.handleAddNote,
    startCreatingPassageNote: notes.startCreatingPassageNote,
    startEditingNote: notes.startEditingNote,
    handleSaveNew: notes.handleSaveNew,
    handleSaveEdit: notes.handleSaveEdit,
    cancelEditor: notes.cancelEditor,
    notifyEditorDirty: notes.notifyEditorDirty,
    handleEditorFocus: notes.handleEditorFocus,
    handleDelete: notes.handleDelete,
    handleNoteDeleteCleanup: notes.handleNoteDeleteCleanup,
    retargetNewDraft: notes.retargetNewDraft,
    retargetEditNote: notes.retargetEditNote,
    ...chapterActions,
  });
}
