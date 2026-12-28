import { useMemo, type RefObject } from "react";
import { motion } from "framer-motion";
import type { HighlightRange } from "@/lib/highlight-utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChapterPager } from "@/components/bible/chapter-pager";
import { CopyrightNotice } from "@/components/bible/copyright-notice";
import { ChapterNotesChrome } from "./chapter-notes-chrome";
import { useKeepVerseInPlace } from "./hooks/use-keep-verse-in-place";
import { useVerseRowActions } from "./hooks/use-verse-row-actions";
import type { VerseItem } from "./passage-verse-items";
import type { PassageNotesInteraction } from "./hooks/use-passage-notes-interaction";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/use-theme";
import { HeartMemorizeNudge } from "./heart-memorize-nudge";
import { useChapterHearts, type SavedSpan } from "./hooks/use-chapter-hearts";
import { draftsByRow, RowDraftsContext } from "./passage-row-drafts";
import { PassageVerseList } from "./passage-verse-list";
import { useDragAutoScroll } from "@/hooks/use-drag-auto-scroll";

interface PassageViewBodyProps {
  book: string;
  chapter: number;
  dataCopyright: string;
  passageKey: string;
  containerClass: string;
  topGridClass: string;
  /** Column template shared with verse rows and chapter overlay. */
  passageGridClass: string;
  viewportRef: RefObject<HTMLDivElement | null>;
  filteredVerses: VerseItem[];
  showSectionHeaders: boolean;
  passageNotesInteraction: PassageNotesInteraction;
  isFocusMode: boolean;
  focusGlowAmount: number;
  hasFocusRange: boolean;
  focusRange: { startVerse: number; endVerse: number } | null;
  reenteringFromGroup: Set<number>;
  highlightsByVerse: Map<number, HighlightRange[]>;
  forceAddButtonVisible: boolean;
  onCreateHighlight: (
    verse: number,
    startOffset: number,
    endOffset: number,
    color: string,
  ) => void;
  onDeleteHighlight: (highlightId: string) => void;
  onRecolorHighlight: (highlightId: string, color: string) => void;
  savedVersesForChapter: SavedSpan[] | undefined;
  /** Resolves to false when the change could not be saved. */
  onToggleSaved: (
    startVerse: number,
    endVerse: number,
  ) => Promise<boolean> | void;
  /** A tour is running: no selection bar and no heart nudge. */
  tourActive: boolean;
}

export function PassageViewBody({
  book,
  chapter,
  dataCopyright,
  passageKey,
  containerClass,
  topGridClass,
  passageGridClass,
  viewportRef,
  filteredVerses,
  showSectionHeaders,
  passageNotesInteraction,
  isFocusMode,
  focusGlowAmount,
  hasFocusRange,
  focusRange,
  reenteringFromGroup,
  highlightsByVerse,
  forceAddButtonVisible,
  onCreateHighlight,
  onDeleteHighlight,
  onRecolorHighlight,
  savedVersesForChapter,
  onToggleSaved,
  tourActive,
}: PassageViewBodyProps) {
  const {
    containerRef,
    selectedVerses,
    passageDraftVerses,
    isDragging,
    isInSelection,
    isPassageSelection,
    verseToPassageAnchor,
    passageNotesByAnchor,
    hoveredPassageBubble,
    hoveredSingleBubble,
    openVerseKeys,
    openPassageKeys,
    openEditors,
    currentFocusTarget,
    newDraftsByAnchor,
    editComposersByAnchor,
    savedEditOverrides,
    retargetingEditorKey,
    inPlaceRetargetActive,
    editingNoteIds,
    handleMouseEnter,
    handleMouseUp,
    openPassageNotes,
    closeNotesInSpan,
    chapterNotesPanel,
    requestClearSelection,
    chapterDrafts,
  } = passageNotesInteraction;

  useDragAutoScroll({
    viewportRef,
    isActive: isDragging,
    onPointerOverVerse: handleMouseEnter,
  });

  const switchPassage = useKeepVerseInPlace(
    containerRef,
    viewportRef,
    openPassageNotes,
  );

  const {
    nudge: heartNudge,
    hoveredSavedPassage,
    handleSavedPassageHoverEnter,
    handleSavedPassageHoverLeave,
    railMarks,
    railMarksByRow,
    railPastHeadings,
    savedPassagesByAnchor,
    heartsByVerse,
    selectionBarsByAnchor,
  } = useChapterHearts({
    book,
    chapter,
    items: filteredVerses,
    savedVersesForChapter,
    onToggleSaved,
    selectedVerses,
    isPassageSelection,
    onClearSelection: requestClearSelection,
    suppressed: isFocusMode || tourActive,
  });

  const currentChapter = useMemo(() => ({ book, chapter }), [book, chapter]);

  const rowDrafts = useMemo(
    () =>
      draftsByRow(filteredVerses, {
        newDraftsByAnchor,
        editComposersByAnchor,
        savedEditOverrides,
        chapterDrafts,
      }),
    [
      chapterDrafts,
      editComposersByAnchor,
      filteredVerses,
      newDraftsByAnchor,
      savedEditOverrides,
    ],
  );

  const rowActions = useVerseRowActions(passageNotesInteraction, {
    handleCreateHighlight: onCreateHighlight,
    handleDeleteHighlight: onDeleteHighlight,
    handleRecolorHighlight: onRecolorHighlight,
    handleSavedPassageHoverEnter,
    handleSavedPassageHoverLeave,
    handleToggleSaved: (startVerse, endVerse) =>
      void onToggleSaved(startVerse, endVerse),
  });

  const { darkMode } = useTheme();

  const focusGlowStyle = useMemo(() => {
    if (!isFocusMode || focusGlowAmount <= 0) return undefined;

    // Against a dark canvas the rim needs far less primary mixed in before it
    // registers; at light-mode strength it blooms across the whole viewport.
    const intensity = darkMode ? 0.38 : 1;
    const innerPercent = Math.round((10 + focusGlowAmount * 0.18) * intensity);
    const outerPercent = Math.round((5 + focusGlowAmount * 0.1) * intensity);
    const innerBlur = Math.round(10 + focusGlowAmount * 0.12);
    const outerBlur = Math.round(20 + focusGlowAmount * 0.08);

    return {
      boxShadow: `inset 0 0 ${innerBlur}px color-mix(in oklab, var(--primary) ${innerPercent}%, transparent), inset 0 0 ${outerBlur}px color-mix(in oklab, var(--primary) ${outerPercent}%, transparent)`,
    };
  }, [darkMode, focusGlowAmount, isFocusMode]);

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-20 transition-[box-shadow] duration-300"
        style={focusGlowStyle}
      />
      <ScrollArea
        className={cn("relative z-10 h-full min-h-0 overflow-hidden")}
        viewportRef={viewportRef}
      >
        <motion.div
          key={passageKey}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          ref={containerRef}
          className={cn(containerClass, "relative")}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          <div>
            <RowDraftsContext.Provider value={rowDrafts}>
              <PassageVerseList
                items={filteredVerses}
                currentChapter={currentChapter}
                showSectionHeaders={showSectionHeaders}
                isFocusMode={isFocusMode}
                focusRange={hasFocusRange ? focusRange : null}
                reenteringFromGroup={reenteringFromGroup}
                highlightsByVerse={highlightsByVerse}
                forceAddButtonVisible={forceAddButtonVisible}
                actions={rowActions}
                onSwitchPassage={switchPassage}
                onCloseNotesInSpan={closeNotesInSpan}
                selectedVerses={selectedVerses}
                passageDraftVerses={passageDraftVerses}
                isInSelection={isInSelection}
                isPassageSelection={isPassageSelection}
                verseToPassageAnchor={verseToPassageAnchor}
                passageNotesByAnchor={passageNotesByAnchor}
                hoveredPassageBubble={hoveredPassageBubble}
                hoveredSingleBubble={hoveredSingleBubble}
                openVerseKeys={openVerseKeys}
                openPassageKeys={openPassageKeys}
                openEditors={openEditors}
                editingNoteIds={editingNoteIds}
                currentFocusTarget={currentFocusTarget}
                retargetingEditorKey={retargetingEditorKey}
                inPlaceRetargetActive={inPlaceRetargetActive}
                hoveredSavedPassage={hoveredSavedPassage}
                railMarks={railMarks}
                railMarksByRow={railMarksByRow}
                railPastHeadings={railPastHeadings}
                savedPassagesByAnchor={savedPassagesByAnchor}
                heartsByVerse={heartsByVerse}
                selectionBarsByAnchor={selectionBarsByAnchor}
              />
            </RowDraftsContext.Provider>

            <div className={topGridClass}>
              <div>
                <ChapterPager book={book} chapter={chapter} />
                <CopyrightNotice text={dataCopyright} />
              </div>
              <div />
            </div>
          </div>

          {/* Sticky solid overlay over the notes column; verse notes stay put */}
          <ChapterNotesChrome
            panel={chapterNotesPanel}
            notesGridClass={passageGridClass}
          />
        </motion.div>
      </ScrollArea>
      <div className="cl-vignette" aria-hidden />
      <HeartMemorizeNudge {...heartNudge} />
    </div>
  );
}
