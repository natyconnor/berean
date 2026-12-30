import { useEffect, useRef } from "react";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import type { EditorSlot } from "./use-passage-notes-ui-state";

interface UsePassageViewTourParams {
  openEditors: ReadonlyMap<string, EditorSlot>;
  closeNotesAndEditors: () => void;
  handleAddNote: (verse: number) => void;
}

export interface PassageViewTourState {
  forceAddButtonVisible: boolean;
}

/**
 * Drives passage-view side effects required by the trimmed first-run tour
 * (`add-note`, `note-body`). Expand-all and verse-link step handling live
 * elsewhere because those features are taught contextually via staged
 * onboarding hints.
 */
export function usePassageViewTour({
  openEditors,
  closeNotesAndEditors,
  handleAddNote,
}: UsePassageViewTourParams): PassageViewTourState {
  const { activeStep, activeTour } = useTutorial();

  const closeNotesAndEditorsRef = useRef(closeNotesAndEditors);
  const handleAddNoteRef = useRef(handleAddNote);

  useEffect(() => {
    closeNotesAndEditorsRef.current = closeNotesAndEditors;
    handleAddNoteRef.current = handleAddNote;
  }, [closeNotesAndEditors, handleAddNote]);

  const isAddNoteStep = activeTour === "main" && activeStep?.id === "add-note";
  const isNoteEditorStep =
    activeTour === "main" && activeStep?.id === "note-body";

  useEffect(() => {
    if (!isAddNoteStep) return;
    closeNotesAndEditorsRef.current();
  }, [isAddNoteStep]);

  useEffect(() => {
    if (!isNoteEditorStep) return;

    const hasVerseOneEditor = openEditors.has("new:1:1");
    if (!hasVerseOneEditor || openEditors.size === 0) {
      handleAddNoteRef.current(1);
    }
  }, [openEditors, isNoteEditorStep]);

  return { forceAddButtonVisible: isAddNoteStep };
}
