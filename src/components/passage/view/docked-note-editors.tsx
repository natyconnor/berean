import type { ReactNode } from "react";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from "framer-motion";
import { NoteEditor } from "@/components/notes/note-editor";
import { editDraftClientKey, newDraftClientKey } from "@/lib/note-draft";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  draftComposerLayoutId,
  draftComposerMotionProps,
  draftDockLayoutGroupId,
} from "../draft-retarget-presence";
import type {
  EditComposerAtAnchor,
  NewDraftAtAnchor,
} from "../hooks/use-passage-notes-ui-state";
import type { VerseRowActions } from "../hooks/use-verse-row-actions";

interface DockedNoteEditorsProps {
  /** Notes being written. */
  drafts: NewDraftAtAnchor[];
  /** Saved notes being edited that no note bubble on this row shows. */
  editComposers: EditComposerAtAnchor[];
  /** The editor whose verse range is changing: it moves instead of fading. */
  retargetingEditorKey: string | null;
  currentChapter?: { book: string; chapter: number };
  actions: VerseRowActions;
}

/** The open editors that stand on their own in a row's notes column. */
export function DockedNoteEditors({
  drafts,
  editComposers,
  retargetingEditorKey,
  currentChapter,
  actions,
}: DockedNoteEditorsProps) {
  const { retargetNewDraft, retargetEditNote } = actions;
  return (
    <AnimatePresence initial={false}>
      {drafts.map((draft) => (
        <EditorDock
          key={draft.editorKey}
          editorKey={draft.editorKey}
          isRetargeting={retargetingEditorKey === draft.editorKey}
        >
          <NoteEditor
            verseRef={draft.verseRef}
            initialContent={draft.snapshot?.body}
            initialBody={draft.snapshot?.noteBody}
            initialTags={draft.snapshot?.tags}
            variant={editorVariant(draft.verseRef)}
            autosaveKey={
              draft.draftClientKey ??
              newDraftClientKey(
                draft.verseRef.book,
                draft.verseRef.chapter,
                draft.editorKey,
              )
            }
            onSave={(body, tags) =>
              actions.handleSaveNew(draft.verseRef, body, tags)
            }
            onCancel={() => actions.cancelEditor(draft.editorKey)}
            onDirtyChange={(isDirty) =>
              actions.notifyEditorDirty(draft.editorKey, isDirty)
            }
            onFocusWithin={() => actions.handleEditorFocus(draft.editorKey)}
            autoFocus={draft.autoFocus ?? true}
            onRetargetVerse={
              retargetNewDraft
                ? (nextRef, snapshot) =>
                    retargetNewDraft(draft.editorKey, nextRef, snapshot)
                : undefined
            }
          />
        </EditorDock>
      ))}
      {editComposers.map((composer) => (
        <EditorDock
          key={composer.editorKey}
          editorKey={composer.editorKey}
          isRetargeting={retargetingEditorKey === composer.editorKey}
        >
          <NoteEditor
            verseRef={composer.verseRef}
            initialContent={composer.snapshot?.body}
            initialBody={composer.snapshot?.noteBody}
            initialTags={composer.snapshot?.tags}
            variant={editorVariant(composer.verseRef)}
            dirtyAsNewDraft={false}
            rangeDirty
            currentChapter={currentChapter}
            autosaveKey={editDraftClientKey(composer.noteId)}
            draftNoteId={composer.noteId}
            savedNote={composer.savedBaseline}
            onSave={(body, tags) =>
              actions.handleSaveEdit(composer.noteId, body, tags)
            }
            onCancel={() => actions.cancelEditor(composer.editorKey)}
            onDirtyChange={(isDirty) =>
              actions.notifyEditorDirty(composer.editorKey, isDirty)
            }
            onFocusWithin={() => actions.handleEditorFocus(composer.editorKey)}
            onRetargetVerse={
              retargetEditNote
                ? (nextRef, snapshot) =>
                    retargetEditNote(composer.noteId, nextRef, snapshot)
                : undefined
            }
          />
        </EditorDock>
      ))}
    </AnimatePresence>
  );
}

function editorVariant({ startVerse, endVerse }: VerseRef) {
  return startVerse !== endVerse ? "passage" : "default";
}

/** Fades one editor in and out, or slides it when its verse range changes. */
function EditorDock({
  editorKey,
  isRetargeting,
  children,
}: {
  editorKey: string;
  isRetargeting: boolean;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion() === true;
  const composerMotion = draftComposerMotionProps(isRetargeting, reduceMotion);
  const layoutId = draftComposerLayoutId(editorKey);
  return (
    <LayoutGroup id={draftDockLayoutGroupId(editorKey)} inherit={false}>
      <motion.div
        layout
        layoutId={layoutId}
        data-draft-layout-id={layoutId}
        data-note-surface
        initial={composerMotion.initial}
        animate={composerMotion.animate}
        exit={composerMotion.exit}
        transition={composerMotion.transition}
      >
        {children}
      </motion.div>
    </LayoutGroup>
  );
}
