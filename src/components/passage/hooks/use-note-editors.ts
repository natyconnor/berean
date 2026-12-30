import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";

import { logInteraction } from "@/lib/dev-log";
import {
  separateDraftClientKey,
  snapshotFromDraft,
  type PersistableDraft,
} from "@/lib/note-draft";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { targetFromVerseRef } from "./focus-target";
import { withLatestDraftText } from "./latest-draft-text";
import {
  editorViews,
  matchingNewDraft,
  newEditorKeyFor,
  NO_NOTE_EDITORS,
  passageNoteEditorsReducer,
} from "./passage-note-editors";
import type { ActiveTarget } from "./use-active-target";

export type NoteEditors = ReturnType<typeof useNoteEditors>;

export function getVerseRefLogDetails(verseRef: VerseRef) {
  return {
    book: verseRef.book,
    chapter: verseRef.chapter,
    startVerse: verseRef.startVerse,
    endVerse: verseRef.endVerse,
    isPassage: verseRef.startVerse !== verseRef.endVerse,
  };
}

/**
 * The note editors open on the chapter, with the text their saved drafts have
 * now. Every change to them is a reducer action in passage-note-editors.ts.
 */
export function useNoteEditors({
  chapterDrafts,
  chapterDraftsReady,
  activeTarget,
}: {
  chapterDrafts: PersistableDraft[] | undefined;
  chapterDraftsReady: boolean | undefined;
  activeTarget: ActiveTarget;
}) {
  const { activeEditorKeyRef, markTargetActive } = activeTarget;
  const [editorState, dispatchEditors] = useReducer(
    passageNoteEditorsReducer,
    NO_NOTE_EDITORS,
  );
  const { editors: openEditors } = editorState;
  // Callbacks read the editors and drafts from here so they don't change
  // identity on every keystroke-level update.
  const editorsRef = useRef(editorState);
  useLayoutEffect(() => {
    editorsRef.current = editorState;
  }, [editorState]);
  const chapterDraftsRef = useRef(chapterDrafts);
  useLayoutEffect(() => {
    chapterDraftsRef.current = chapterDrafts;
  }, [chapterDrafts]);

  const { editingNoteIds, draftCoveredVerses, passageDraftVerses } = useMemo(
    () => editorViews(openEditors),
    [openEditors],
  );
  // Separate, because drafts change on every keystroke.
  const { newDraftsByAnchor, editComposersByAnchor, savedEditOverrides } =
    useMemo(
      () => editorViews(withLatestDraftText(openEditors, chapterDrafts)),
      [chapterDrafts, openEditors],
    );

  const addNewDraft = useCallback(
    (ref: VerseRef) => {
      const persisted = matchingNewDraft(chapterDraftsRef.current, ref);
      const verseRef = persisted?.verseRef ?? ref;
      const { editors } = editorsRef.current;
      if (!newEditorKeyFor(editors, ref, verseRef, persisted?.clientKey)) {
        return;
      }
      markTargetActive(targetFromVerseRef(verseRef));
      logInteraction("notes", "editor-opened", {
        mode: "create",
        ...getVerseRefLogDetails(verseRef),
      });
      dispatchEditors({
        type: "openNew",
        ref,
        verseRef,
        snapshot: persisted ? snapshotFromDraft(persisted) : undefined,
        draftClientKey:
          persisted?.clientKey ??
          (chapterDraftsReady === false
            ? separateDraftClientKey(ref)
            : undefined),
      });
    },
    [chapterDraftsReady, markTargetActive],
  );

  const removeEditor = useCallback(
    (key: string) => {
      if (activeEditorKeyRef.current === key) {
        activeEditorKeyRef.current = null;
      }
      dispatchEditors({ type: "remove", keys: [key] });
    },
    [activeEditorKeyRef],
  );

  const notifyEditorDirty = useCallback((key: string, isDirty: boolean) => {
    dispatchEditors({ type: "setDirty", key, dirty: isDirty });
  }, []);

  const handleEditorFocus = useCallback(
    (key: string) => {
      const slot = editorsRef.current.editors.get(key);
      if (!slot) return;
      activeEditorKeyRef.current = key;
      markTargetActive(targetFromVerseRef(slot.verseRef));
    },
    [activeEditorKeyRef, markTargetActive],
  );

  return {
    openEditors,
    editorsRef,
    chapterDraftsRef,
    dispatchEditors,
    retargetingEditorKey: editorState.retargetingKey,
    inPlaceRetargetActive: editorState.inPlaceRetarget,
    hasDirtyEditors: editorState.dirty.size > 0,
    editingNoteIds,
    draftCoveredVerses,
    passageDraftVerses,
    newDraftsByAnchor,
    editComposersByAnchor,
    savedEditOverrides,
    addNewDraft,
    removeEditor,
    notifyEditorDirty,
    handleEditorFocus,
  };
}
