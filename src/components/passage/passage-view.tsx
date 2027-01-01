import { PassageChapterView } from "./passage-chapter-view";

interface PassageViewProps {
  book: string;
  chapter: number;
  /** Scroll to these verses and tint them. */
  focusRange?: { startVerse: number; endVerse: number } | null;
  /** From a search result, the notes in `focusRange` open too. */
  focusSource?: "search";
  /** Open the notes on these verses without scrolling or tinting. */
  openNotesInRange?: { startVerse: number; endVerse: number } | null;
}

export function PassageView({
  book,
  chapter,
  focusRange = null,
  focusSource,
  openNotesInRange = null,
}: PassageViewProps) {
  return (
    <PassageChapterView
      key={`${book}-${chapter}`}
      book={book}
      chapter={chapter}
      focusRange={focusRange}
      openNotesInRange={
        focusSource === "search" ? focusRange : openNotesInRange
      }
    />
  );
}
