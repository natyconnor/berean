import { useCallback, useMemo } from "react";
import { useQuery } from "convex-helpers/react/cache";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { api } from "../../../../convex/_generated/api";
import { logInteraction } from "@/lib/dev-log";
import type { HighlightRange } from "@/lib/highlight-utils";
import { saveStamp } from "@/lib/server-clock";
import type { ErrorBanner } from "./use-error-banner";

/** The chapter's highlights by verse, and adding, removing and recoloring. */
export function useChapterHighlights(
  book: string,
  chapter: number,
  { show: showError, clear: clearError }: ErrorBanner,
) {
  const chapterHighlights = useQuery(api.highlights.getForChapter, {
    book,
    chapter,
  });
  const createHighlightMutation = useMutation(api.highlights.create);
  const removeHighlightMutation = useMutation(api.highlights.remove);
  const updateHighlightColorMutation = useMutation(api.highlights.updateColor);

  const highlightsByVerse = useMemo(() => {
    const map = new Map<number, HighlightRange[]>();
    if (!chapterHighlights) return map;
    for (const hl of chapterHighlights) {
      const ranges = map.get(hl.verse) ?? [];
      ranges.push({
        highlightId: hl._id,
        startOffset: hl.startOffset,
        endOffset: hl.endOffset,
        color: hl.color,
        createdAt: hl.createdAt,
      });
      map.set(hl.verse, ranges);
    }
    return map;
  }, [chapterHighlights]);

  /** Logs whether a highlight change was saved, and tells the reader if not. */
  const reportHighlightChange = useCallback(
    (
      change: Promise<unknown>,
      savedEvent: string,
      failedEvent: string,
      details: { color?: string; verse?: number },
    ) => {
      void change
        .then(() => {
          logInteraction("reader", savedEvent, { book, chapter, ...details });
          clearError();
        })
        .catch(() => {
          logInteraction("reader", failedEvent, { book, chapter, ...details });
          showError("Couldn't update highlight. Please try again.");
        });
    },
    [book, chapter, clearError, showError],
  );

  const createHighlight = useCallback(
    (verse: number, startOffset: number, endOffset: number, color: string) =>
      reportHighlightChange(
        createHighlightMutation({
          book,
          chapter,
          verse,
          startOffset,
          endOffset,
          color,
          ...saveStamp(),
        }),
        "highlight-created",
        "highlight-create-failed",
        { color, verse },
      ),
    [book, chapter, createHighlightMutation, reportHighlightChange],
  );

  const deleteHighlight = useCallback(
    (highlightId: string) =>
      reportHighlightChange(
        removeHighlightMutation({ id: highlightId as Id<"highlights"> }),
        "highlight-deleted",
        "highlight-delete-failed",
        {},
      ),
    [removeHighlightMutation, reportHighlightChange],
  );

  const recolorHighlight = useCallback(
    (highlightId: string, color: string) =>
      reportHighlightChange(
        updateHighlightColorMutation({
          id: highlightId as Id<"highlights">,
          color,
        }),
        "highlight-recolored",
        "highlight-recolor-failed",
        { color },
      ),
    [reportHighlightChange, updateHighlightColorMutation],
  );

  return {
    highlightsByVerse,
    createHighlight,
    deleteHighlight,
    recolorHighlight,
  };
}
