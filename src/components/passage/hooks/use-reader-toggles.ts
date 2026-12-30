import { useCallback } from "react";
import { logInteraction } from "@/lib/dev-log";
import type { PassageNotesInteraction } from "./use-passage-notes-interaction";
import { useStoredToggle } from "./use-stored-toggle";

interface UseReaderTogglesParams {
  book: string;
  chapter: number;
  notes: Pick<
    PassageNotesInteraction,
    "areAllNotesExpanded" | "expandAllNotes" | "collapseAllNotes"
  >;
}

/** The header's two switches: Expand all and section headers. */
export function useReaderToggles({
  book,
  chapter,
  notes: { areAllNotesExpanded, expandAllNotes, collapseAllNotes },
}: UseReaderTogglesParams) {
  const [showSectionHeaders, toggleSectionHeaders] = useStoredToggle(
    "bible-section-headers",
  );

  // Opens every note group in this chapter, as if each were clicked; they
  // close the usual ways. Once all are open it closes them.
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
    expandAllNotes();
  }, [areAllNotesExpanded, book, chapter, collapseAllNotes, expandAllNotes]);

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
    handleExpandAllNotesToggle,
    handleSectionHeadersToggle,
  };
}
