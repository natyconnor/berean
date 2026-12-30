import { useMemo, useRef } from "react";
import { useQuery } from "convex-helpers/react/cache";
import { Loader2 } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import { useEsvPassage } from "@/hooks/use-esv-passage";
import { getAdjacentChapterDestinations } from "@/lib/chapter-navigation";
import { logInteraction } from "@/lib/dev-log";
import { useTabs } from "@/lib/use-tabs";
import { cn } from "@/lib/utils";
import { ChapterLoadError } from "./chapter-load-error";
import { useChapterHighlights } from "./hooks/use-chapter-highlights";
import { useChapterLoadLog } from "./hooks/use-chapter-load-log";
import { useChapterMemorizeControl } from "./hooks/use-chapter-memorize-control";
import { useChapterVerseItems } from "./hooks/use-chapter-verse-items";
import { useErrorBanner } from "./hooks/use-error-banner";
import { usePassageKeyboardShortcuts } from "./hooks/use-passage-keyboard-shortcuts";
import { usePassageNotesInteraction } from "./hooks/use-passage-notes-interaction";
import { usePassageScrollRestoration } from "./hooks/use-passage-scroll-restoration";
import { usePassageViewTour } from "./hooks/use-passage-view-tour";
import { useReaderToggles } from "./hooks/use-reader-toggles";
import { useToggleSavedVerses } from "./hooks/use-toggle-saved-verses";
import { PASSAGE_COLUMNS_CLASS } from "./passage-columns";
import { PassageViewBody } from "./passage-view-body";
import { DragOpenNotes } from "./view/drag-open-notes";
import { PassageViewHeader } from "./passage-view-header";

const PASSAGE_CONTENT_GUTTER_CLASS = "pl-16 pr-5";
const PASSAGE_CONTAINER_CLASS = cn(
  "max-w-[1320px] mx-auto pb-24",
  PASSAGE_CONTENT_GUTTER_CLASS,
);
const PASSAGE_HEADER_INNER_CLASS = cn(
  "max-w-[1320px] mx-auto",
  PASSAGE_CONTENT_GUTTER_CLASS,
);
const PASSAGE_TOP_GRID_CLASS = cn("grid", PASSAGE_COLUMNS_CLASS);
const FOCUS_GLOW_AMOUNT = 200;

interface PassageChapterViewProps {
  book: string;
  chapter: number;
  focusRange: { startVerse: number; endVerse: number } | null;
  /** Open the note groups inside `focusRange` (arrived from a search result). */
  openNotesInFocusRange: boolean;
  isFocusMode: boolean;
  toggleFocusMode: () => void;
}

export function PassageChapterView({
  book,
  chapter,
  focusRange,
  openNotesInFocusRange,
  isFocusMode,
  toggleFocusMode,
}: PassageChapterViewProps) {
  const {
    data,
    loading,
    error,
    retry: retryPassage,
  } = useEsvPassage(book, chapter);
  const savedVersesForChapter = useQuery(api.savedVerses.listForChapter, {
    book,
    chapter,
  });
  const memorizeControl = useChapterMemorizeControl(
    book,
    chapter,
    savedVersesForChapter,
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  const { navigateActiveTab } = useTabs();
  const { previous, next } = getAdjacentChapterDestinations(book, chapter);
  const { activeTour } = useTutorial();
  const passageNotesInteraction = usePassageNotesInteraction(book, chapter, {
    isFocusMode,
    openNotesInRange: openNotesInFocusRange ? focusRange : null,
  });
  const {
    containerRef,
    chapterNotesReady,
    chapterScopedNotes,
    chapterNotesPanel,
    singleVerseNotes,
    passageNotesByAnchor,
    areAllNotesExpanded,
    openNotesInSpan,
  } = passageNotesInteraction;

  const {
    showSectionHeaders,
    handleFocusModeToggle,
    handleExpandAllNotesToggle,
    handleSectionHeadersToggle,
  } = useReaderToggles({
    book,
    chapter,
    isFocusMode,
    toggleFocusMode,
    notes: passageNotesInteraction,
  });

  const errorBanner = useErrorBanner();
  const handleToggleSaved = useToggleSavedVerses(book, chapter, errorBanner);
  const {
    highlightsByVerse,
    createHighlight,
    deleteHighlight,
    recolorHighlight,
  } = useChapterHighlights(book, chapter, errorBanner);

  const { forceAddButtonVisible } = usePassageViewTour(passageNotesInteraction);

  const chapterNoteStats = useMemo(() => {
    let chapterNotesCount = chapterScopedNotes.length;
    let maxNotesPerVerse = 0;
    for (const notes of singleVerseNotes.values()) {
      chapterNotesCount += notes.length;
      if (notes.length > maxNotesPerVerse) {
        maxNotesPerVerse = notes.length;
      }
    }
    for (const notes of passageNotesByAnchor.values()) {
      chapterNotesCount += notes.length;
    }
    return { chapterNotesCount, maxNotesPerVerse };
  }, [chapterScopedNotes.length, passageNotesByAnchor, singleVerseNotes]);

  const { verseItems, reenteringFromGroup } = useChapterVerseItems(
    data?.verses,
    passageNotesInteraction,
    showSectionHeaders,
  );

  const hasFocusRange =
    typeof focusRange?.startVerse === "number" &&
    typeof focusRange?.endVerse === "number";
  const focusStartVerse = focusRange?.startVerse;
  const focusEndVerse = focusRange?.endVerse;
  const focusRequestKey = hasFocusRange
    ? `${book}|${chapter}|${focusStartVerse}|${focusEndVerse}`
    : null;
  // Notes loading in moves the verse, so scroll to it again then, but not when
  // a note is added or deleted later.
  const focusLayoutKey = focusRequestKey
    ? `${focusRequestKey}|${chapterNotesReady}`
    : null;

  useChapterLoadLog({
    book,
    chapter,
    hasFocusRange,
    loading,
    error,
    verseCount: data?.verses.length,
  });

  usePassageKeyboardShortcuts({
    previous,
    next,
    navigateActiveTab,
    onToggleExpandAllNotes: handleExpandAllNotesToggle,
    onToggleFocusMode: handleFocusModeToggle,
    onToggleSectionHeaders: handleSectionHeadersToggle,
  });

  const { isScrolled } = usePassageScrollRestoration({
    book,
    chapter,
    focusStartVerse,
    focusRequestKey,
    focusLayoutKey,
    hasData: !!data,
    containerRef,
    viewportRef,
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <ChapterLoadError
        error={error}
        onRetry={() => {
          logInteraction("reader", "chapter-retry-requested", {
            book,
            chapter,
          });
          retryPassage();
        }}
      />
    );
  }

  if (!data) return null;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {errorBanner.message ? (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-sm text-destructive"
        >
          {errorBanner.message}
        </div>
      ) : null}
      <PassageViewHeader
        book={book}
        chapter={chapter}
        isScrolled={isScrolled}
        passageGridClass={PASSAGE_COLUMNS_CLASS}
        headerInnerClass={PASSAGE_HEADER_INNER_CLASS}
        areAllNotesExpanded={areAllNotesExpanded}
        isFocusMode={isFocusMode}
        showSectionHeaders={showSectionHeaders}
        hasAnyNotes={chapterNoteStats.chapterNotesCount > 0}
        chapterNotesCount={chapterNoteStats.chapterNotesCount}
        maxNotesPerVerse={chapterNoteStats.maxNotesPerVerse}
        onToggleExpandAllNotes={handleExpandAllNotesToggle}
        onToggleFocusMode={handleFocusModeToggle}
        onToggleSectionHeaders={handleSectionHeadersToggle}
        chapterScopedNoteCount={chapterScopedNotes.length}
        chapterNotesOpen={chapterNotesPanel.overlayOpen}
        hasChapterDraft={chapterNotesPanel.hasChapterDraft}
        onChapterNotesClick={chapterNotesPanel.handleHeaderToggle}
        memorize={memorizeControl}
      />

      <DragOpenNotes
        containerRef={containerRef}
        viewportRef={viewportRef}
        enabled={!isFocusMode && activeTour === null}
        onOpenSpan={openNotesInSpan}
      />
      <PassageViewBody
        book={book}
        chapter={chapter}
        dataCopyright={data.copyright}
        passageKey={`${book}-${chapter}`}
        containerClass={PASSAGE_CONTAINER_CLASS}
        topGridClass={PASSAGE_TOP_GRID_CLASS}
        passageGridClass={PASSAGE_COLUMNS_CLASS}
        viewportRef={viewportRef}
        filteredVerses={verseItems}
        showSectionHeaders={showSectionHeaders}
        passageNotesInteraction={passageNotesInteraction}
        isFocusMode={isFocusMode}
        focusGlowAmount={FOCUS_GLOW_AMOUNT}
        hasFocusRange={hasFocusRange}
        focusRange={focusRange}
        reenteringFromGroup={reenteringFromGroup}
        highlightsByVerse={highlightsByVerse}
        forceAddButtonVisible={forceAddButtonVisible}
        onCreateHighlight={createHighlight}
        onDeleteHighlight={deleteHighlight}
        onRecolorHighlight={recolorHighlight}
        savedVersesForChapter={savedVersesForChapter}
        onToggleSaved={handleToggleSaved}
        tourActive={activeTour !== null}
      />
    </div>
  );
}
