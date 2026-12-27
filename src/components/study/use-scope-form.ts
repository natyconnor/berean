import { useCallback, useMemo, useState } from "react";

import type { TagMatchMode } from "@/lib/tag-utils";

import type { ChapterRange } from "./study-scope-book-picker";
import { formatScopeSummary } from "./study-scope-summary";

/** The controlled state + handlers a `ScopeForm` renders. */
export interface ScopeFormControls {
  selectedBooks: string[];
  chapterRanges: Map<string, ChapterRange>;
  selectedTags: string[];
  tagMatchMode: TagMatchMode;
  onToggleBook: (bookName: string) => void;
  onSetChapterRange: (book: string, range: ChapterRange | null) => void;
  onSelectPreset: (books: string[]) => void;
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  onSetTagMatchMode: (mode: TagMatchMode) => void;
}

/** Owns the passage-scope + tag selection state of the Study session builder. */
export function useScopeForm() {
  const [selectedBooks, setSelectedBooks] = useState<string[]>([]);
  const [chapterRanges, setChapterRanges] = useState<Map<string, ChapterRange>>(
    new Map(),
  );
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<TagMatchMode>("any");

  const scope = useMemo(
    () => ({
      books: selectedBooks,
      chapterRanges: Array.from(chapterRanges, ([book, range]) => ({
        book,
        startChapter: range.start,
        endChapter: range.end,
      })),
      tags: selectedTags,
      tagMatchMode,
    }),
    [selectedBooks, chapterRanges, selectedTags, tagMatchMode],
  );

  const onToggleBook = useCallback(
    (bookName: string) => {
      const removing = selectedBooks.includes(bookName);
      setSelectedBooks((prev) =>
        removing ? prev.filter((b) => b !== bookName) : [...prev, bookName],
      );
      if (!removing) return;
      setChapterRanges((ranges) => {
        if (!ranges.has(bookName)) return ranges;
        const next = new Map(ranges);
        next.delete(bookName);
        return next;
      });
    },
    [selectedBooks],
  );

  const onSetChapterRange = useCallback(
    (book: string, range: ChapterRange | null) => {
      setChapterRanges((prev) => {
        const next = new Map(prev);
        if (range) {
          next.set(book, range);
        } else {
          next.delete(book);
        }
        return next;
      });
    },
    [],
  );

  const onSelectPreset = useCallback((books: string[]) => {
    setSelectedBooks(books);
    // Empty ranges mean each listed book in full — same as a fresh book toggle.
    setChapterRanges(new Map());
  }, []);

  const onToggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }, []);

  const onClearTags = useCallback(() => {
    setSelectedTags([]);
  }, []);

  return {
    selectedBooks,
    chapterRanges,
    selectedTags,
    tagMatchMode,
    onToggleBook,
    onSetChapterRange,
    onSelectPreset,
    onToggleTag,
    onClearTags,
    onSetTagMatchMode: setTagMatchMode,
    scope,
    /** Human summary used as a default name / footer label. */
    summaryText: formatScopeSummary(scope),
  };
}
