import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { ChapterMemorizeControl } from "@/components/bible/chapter-header";
import { useMemorizeSheet } from "@/components/memory/memorize/memorize-context";
import { chapterMemorizeState } from "@/lib/chapter-memorize";
import { logInteraction } from "@/lib/dev-log";

/**
 * The header's Memorize button for this chapter, or null while the chapter's
 * hearts load and when it can't be memorized.
 */
export function useChapterMemorizeControl(
  book: string,
  chapter: number,
  savedVersesForChapter: Parameters<typeof chapterMemorizeState>[2],
): ChapterMemorizeControl | null {
  const memorizeSheet = useMemorizeSheet();
  const navigate = useNavigate();
  const state = useMemo(
    () => chapterMemorizeState(book, chapter, savedVersesForChapter),
    [book, chapter, savedVersesForChapter],
  );
  return useMemo(() => {
    if (!state) return null;
    return {
      state,
      onMemorize: (opener) => {
        logInteraction("reader", "memorize-chapter-opened", { book, chapter });
        memorizeSheet.open(
          {
            kind: "chapters",
            book,
            startChapter: chapter,
            endChapter: chapter,
          },
          { returnFocusTo: opener },
        );
      },
      onOpenPack: (packId) => {
        void navigate({ to: "/memory/$packId", params: { packId } });
      },
    };
  }, [book, chapter, state, memorizeSheet, navigate]);
}
