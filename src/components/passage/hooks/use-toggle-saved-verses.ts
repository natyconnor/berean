import { useCallback } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { logInteraction } from "@/lib/dev-log";
import type { ErrorBanner } from "./use-error-banner";

/**
 * Hearts or unhearts a span of the chapter. Resolves to false, and tells the
 * reader, when the change could not be saved. `showFailure` can tell the
 * reader itself; the banner does when it is left out or returns false.
 */
export type ToggleSavedVerses = (
  startVerse: number,
  endVerse: number,
  showFailure?: () => boolean,
) => Promise<boolean>;

export function useToggleSavedVerses(
  book: string,
  chapter: number,
  { show: showError, clear: clearError }: ErrorBanner,
): ToggleSavedVerses {
  const toggleSavedMutation = useMutation(api.savedVerses.toggle);
  return useCallback(
    (startVerse, endVerse, showFailure) =>
      toggleSavedMutation({
        book,
        chapter,
        startVerse,
        endVerse,
      })
        .then((result) => {
          logInteraction("savedVerses", "toggled", {
            book,
            chapter,
            startVerse,
            endVerse,
            result,
          });
          clearError();
          return true;
        })
        .catch((err: unknown) => {
          logInteraction("savedVerses", "toggle-failed", {
            book,
            chapter,
            startVerse,
            endVerse,
            message: err instanceof Error ? err.message : "unknown-error",
          });
          if (!showFailure?.()) {
            showError("Couldn't update heart. Please try again.");
          }
          return false;
        }),
    [book, chapter, clearError, showError, toggleSavedMutation],
  );
}
