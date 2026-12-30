import { useEffect, useRef } from "react";
import { logInteraction } from "@/lib/dev-log";

interface UseChapterLoadLogParams {
  book: string;
  chapter: number;
  hasFocusRange: boolean;
  loading: boolean;
  error: string | null;
  /** Undefined until the chapter's text is in. */
  verseCount: number | undefined;
}

/** Logs once when a chapter's text loads, or fails to. */
export function useChapterLoadLog({
  book,
  chapter,
  hasFocusRange,
  loading,
  error,
  verseCount,
}: UseChapterLoadLogParams): void {
  const lastLoggedRef = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (error) {
      const errorKey = `error:${book}:${chapter}:${hasFocusRange}`;
      if (lastLoggedRef.current === errorKey) return;
      lastLoggedRef.current = errorKey;
      logInteraction("reader", "chapter-load-failed", {
        book,
        chapter,
        hasFocusRange,
      });
      return;
    }
    if (verseCount === undefined) return;
    const loadedKey = `loaded:${book}:${chapter}:${hasFocusRange}:${verseCount}`;
    if (lastLoggedRef.current === loadedKey) return;
    lastLoggedRef.current = loadedKey;
    logInteraction("reader", "chapter-loaded", {
      book,
      chapter,
      hasFocusRange,
      verseCount,
    });
  }, [book, chapter, error, hasFocusRange, loading, verseCount]);
}
