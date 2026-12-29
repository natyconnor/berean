import { NoteEditor } from "@/components/notes/note-editor";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { editDraftClientKey } from "@/lib/note-draft";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { Id } from "../../../../convex/_generated/dataModel";
import type {
  NewDraftSnapshot,
  SavedEditOverride,
} from "../hooks/passage-note-editors";

/** What a note bubble tells the reader about the saved notes open in it. */
export interface SavedNoteEditorCallbacks {
  onSaveEdit: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => void | Promise<void>;
  onCancelEdit: (noteId: Id<"notes">) => void;
  onEditorDirtyChange?: (noteId: Id<"notes">, isDirty: boolean) => void;
  onEditorFocus?: (noteId: Id<"notes">) => void;
  onRetargetVerse?: (
    noteId: Id<"notes">,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
}

/** The editor a saved note turns into, in its place in a note bubble. */
export function SavedNoteEditor({
  note,
  override,
  variant,
  onSaveEdit,
  onCancelEdit,
  onEditorDirtyChange,
  onEditorFocus,
  onRetargetVerse,
}: SavedNoteEditorCallbacks & {
  note: NoteWithRef;
  /** Its open edit, when that has moved or been typed in. */
  override: SavedEditOverride | undefined;
  variant?: "passage";
}) {
  const { noteId } = note;
  const snapshot = override?.snapshot;
  return (
    <NoteEditor
      verseRef={override?.verseRef ?? note.verseRef}
      initialContent={snapshot?.body ?? note.content}
      initialBody={snapshot ? snapshot.noteBody : note.body}
      initialTags={snapshot?.tags ?? note.tags}
      variant={variant}
      dirtyAsNewDraft={false}
      rangeDirty={override?.rangeDirty ?? false}
      autosaveKey={editDraftClientKey(noteId)}
      draftNoteId={noteId}
      savedNote={
        override?.savedBaseline ?? {
          content: note.content,
          body: note.body,
          tags: note.tags,
          verseRef: note.verseRef,
        }
      }
      onSave={(body, tags) => onSaveEdit(noteId, body, tags)}
      onCancel={() => onCancelEdit(noteId)}
      onDirtyChange={
        onEditorDirtyChange &&
        ((isDirty) => onEditorDirtyChange(noteId, isDirty))
      }
      onFocusWithin={onEditorFocus && (() => onEditorFocus(noteId))}
      onRetargetVerse={
        onRetargetVerse &&
        ((nextRef, next) => onRetargetVerse(noteId, nextRef, next))
      }
    />
  );
}
