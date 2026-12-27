import { useOptionalTutorial } from "./tutorial-context";

const NOTE_BODY_PREVIEW =
  "The original Greek is Logos, literally meaning 'word' but also carrying with it cosmic meaning, ringing in echoes of…";

/** What the first-run tour shows in the note editor. */
export function useNoteEditorTour(): {
  bodyTourId: string | undefined;
  tutorialPreviewText: string | undefined;
} {
  const tutorial = useOptionalTutorial();
  const isNoteBody = tutorial?.isStepActive("main", "note-body") ?? false;

  return {
    bodyTourId: isNoteBody ? "note-editor-body" : undefined,
    tutorialPreviewText: isNoteBody ? NOTE_BODY_PREVIEW : undefined,
  };
}
