import { useCallback } from "react";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import { logInteraction } from "@/lib/dev-log";
import type { PassageNotesInteraction } from "./use-passage-notes-interaction";
import { useStoredToggle } from "./use-stored-toggle";

interface UseReaderTogglesParams {
  book: string;
  chapter: number;
  isFocusMode: boolean;
  toggleFocusMode: () => void;
  notes: Pick<
    PassageNotesInteraction,
    | "normalizeForFocusMode"
    | "areAllNotesExpanded"
    | "expandAllNotes"
    | "collapseAllNotes"
  >;
}

/** The header's three switches: Focus mode, Expand all and section headers. */
export function useReaderToggles({
  book,
  chapter,
  isFocusMode,
  toggleFocusMode,
  notes: {
    normalizeForFocusMode,
    areAllNotesExpanded,
    expandAllNotes,
    collapseAllNotes,
  },
}: UseReaderTogglesParams) {
  const { activeTour, startTour, isFocusModeTutorialComplete } = useTutorial();
  const [showSectionHeaders, toggleSectionHeaders] = useStoredToggle(
    "bible-section-headers",
  );

  const handleFocusModeToggle = useCallback(() => {
    const enabling = !isFocusMode;
    if (enabling) normalizeForFocusMode();
    logInteraction("reader", "focus-mode-changed", {
      book,
      chapter,
      enabled: enabling,
    });
    toggleFocusMode();
    if (enabling && !isFocusModeTutorialComplete && activeTour !== "main") {
      startTour("focusMode");
    }
  }, [
    activeTour,
    book,
    chapter,
    isFocusMode,
    isFocusModeTutorialComplete,
    normalizeForFocusMode,
    startTour,
    toggleFocusMode,
  ]);

  // Opens every note group in this chapter, as if each were clicked; they
  // close the usual ways. Once all are open it closes them. Focus keeps one
  // group open, so Expand all leaves it.
  const handleExpandAllNotesToggle = useCallback(() => {
    const expanding = !areAllNotesExpanded;
    logInteraction("reader", "expand-all-notes-changed", {
      book,
      chapter,
      enabled: expanding,
    });
    if (!expanding) {
      collapseAllNotes();
      return;
    }
    if (isFocusMode) {
      logInteraction("reader", "focus-mode-changed", {
        book,
        chapter,
        enabled: false,
      });
      toggleFocusMode();
    }
    expandAllNotes();
  }, [
    areAllNotesExpanded,
    book,
    chapter,
    collapseAllNotes,
    expandAllNotes,
    isFocusMode,
    toggleFocusMode,
  ]);

  const handleSectionHeadersToggle = useCallback(() => {
    const enabling = !showSectionHeaders;
    logInteraction("reader", "section-headers-changed", {
      book,
      chapter,
      enabled: enabling,
    });
    toggleSectionHeaders();
  }, [book, chapter, showSectionHeaders, toggleSectionHeaders]);

  return {
    showSectionHeaders,
    handleFocusModeToggle,
    handleExpandAllNotesToggle,
    handleSectionHeadersToggle,
  };
}
