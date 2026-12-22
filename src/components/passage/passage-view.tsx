import { useFocusMode } from "./hooks/use-focus-mode";
import { PassageChapterView } from "./passage-chapter-view";

interface PassageViewProps {
  book: string;
  chapter: number;
  focusRange?: { startVerse: number; endVerse: number } | null;
  focusSource?: "search";
}

export function PassageView({
  book,
  chapter,
  focusRange = null,
  focusSource,
}: PassageViewProps) {
  const { isFocusMode, toggleFocusMode } = useFocusMode();

  return (
    <PassageChapterView
      key={`${book}-${chapter}`}
      book={book}
      chapter={chapter}
      focusRange={focusRange}
      openNotesInFocusRange={focusSource === "search"}
      isFocusMode={isFocusMode}
      toggleFocusMode={toggleFocusMode}
    />
  );
}
