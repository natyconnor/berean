import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { passageHoverSpanForNotes } from "@/components/notes/model/note-model";
import type { HighlightRange } from "@/lib/highlight-utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChapterPager } from "@/components/bible/chapter-pager";
import { CopyrightNotice } from "@/components/bible/copyright-notice";
import { VerseRowWithNotes } from "./view/verse-row-with-notes";
import { PassageGroupWithNotes } from "./view/passage-group-with-notes";
import { SectionHeading } from "./section-heading";
import { ChapterNotesChrome } from "./chapter-notes-chrome";
import {
  draftGroupPresenceKey,
  draftSpanLayoutId,
  groupListPresenceMotion,
  groupUsesRetargetMotion,
  listItemTransition,
  singleVersePresenceKind,
  singleVersePresenceMotion,
  verseListPresenceMode,
  type OpenDraftSpan,
} from "./draft-retarget-presence";
import {
  editorsInSpan,
  spanHasVerse,
  spansOverlap,
} from "./hooks/passage-note-groups";
import { useKeepVerseInPlace } from "./hooks/use-keep-verse-in-place";
import { useVerseRowActions } from "./hooks/use-verse-row-actions";
import { verseSpanOfItem, type VerseItem } from "./passage-verse-items";
import type { PassageNotesInteraction } from "./hooks/use-passage-notes-interaction";
import {
  FOCUS_MODE_SPOTLIGHT_VERSE_END,
  FOCUS_MODE_SPOTLIGHT_VERSE_START,
} from "@/components/tutorial/focus-mode-tour";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/use-theme";
import { HeartMemorizeNudge } from "./heart-memorize-nudge";
import { useChapterHearts, type SavedSpan } from "./hooks/use-chapter-hearts";
import { PassageRailPastHeadings } from "./passage-heart-rail";
import { draftsByRow, NO_ROW_DRAFTS } from "./passage-row-drafts";
import { useDragAutoScroll } from "@/hooks/use-drag-auto-scroll";
import {
  logPassagePresence,
  passagePresenceDebugEnabled,
} from "@/lib/dev-passage-presence-logger";

const EMPTY_FOCUS_MAP = new Map<string, number | null>();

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
  onToggleSaved: (startVerse: number, endVerse: number) => void;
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
    currentFocusTarget,
    newDraftsByAnchor,
    editComposersByAnchor,
    savedEditOverrides,
    retargetingEditorKey,
    inPlaceRetargetActive,
    retargetNewDraft,
    retargetEditNote,
    editingNoteIds,
    handleAddNote,
    handleMouseEnter,
    handleMouseUp,
    handlePassageBubbleMouseEnter,
    handlePassageBubbleMouseLeave,
    openVerseNotes,
    closeVerseNotes,
    openPassageNotes,
    closeNotesInSpan,
    startEditingNote,
    handleDelete,
    handleNoteDeleteCleanup,
    handleSaveEdit,
    handleSaveNew,
    cancelEditor,
    notifyEditorDirty,
    handleEditorFocus,
    startCreatingPassageNote,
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
    handleToggleSaved: onToggleSaved,
  });

  const isInHoveredSavedPassage = useCallback(
    (verseNumber: number) =>
      hoveredSavedPassage !== null &&
      verseNumber >= hoveredSavedPassage.startVerse &&
      verseNumber <= hoveredSavedPassage.endVerse,
    [hoveredSavedPassage],
  );

  const hoveredPassageNoteRange = useMemo(() => {
    if (hoveredPassageBubble === null) return null;
    return passageHoverSpanForNotes(
      passageNotesByAnchor.get(hoveredPassageBubble) ?? [],
      savedEditOverrides,
    );
  }, [hoveredPassageBubble, passageNotesByAnchor, savedEditOverrides]);

  const isInHoveredPassageNote = useCallback(
    (verseNumber: number) =>
      hoveredPassageNoteRange !== null &&
      verseNumber >= hoveredPassageNoteRange.startVerse &&
      verseNumber <= hoveredPassageNoteRange.endVerse,
    [hoveredPassageNoteRange],
  );

  const focusDistanceByKey = useMemo(() => {
    if (!isFocusMode) return EMPTY_FOCUS_MAP;

    const hasAnythingOpen =
      openVerseKeys.size > 0 ||
      openPassageKeys.size > 0 ||
      newDraftsByAnchor.size > 0;
    if (!hasAnythingOpen) return EMPTY_FOCUS_MAP;
    if (!currentFocusTarget) return EMPTY_FOCUS_MAP;

    const targetVerse =
      currentFocusTarget.kind === "passage"
        ? currentFocusTarget.anchorVerse
        : currentFocusTarget.verseNumber;
    const focusedIndex = filteredVerses.findIndex((item) =>
      spanHasVerse(verseSpanOfItem(item), targetVerse),
    );

    if (focusedIndex === -1) return EMPTY_FOCUS_MAP;

    const map = new Map<string, number | null>();
    for (let i = 0; i < filteredVerses.length; i++) {
      const item = filteredVerses[i];
      const key =
        item.kind === "passageGroup"
          ? `passage-group-${item.anchorVerse}`
          : String(item.verseNumber);
      map.set(key, Math.abs(i - focusedIndex));
    }

    return map;
  }, [
    isFocusMode,
    openVerseKeys,
    openPassageKeys,
    currentFocusTarget,
    newDraftsByAnchor,
    filteredVerses,
  ]);

  const reduceMotion = useReducedMotion() === true;
  const listPresenceMode = verseListPresenceMode(inPlaceRetargetActive);
  const openDraftSpans = useMemo((): OpenDraftSpan[] => {
    const spans: OpenDraftSpan[] = [];
    for (const drafts of newDraftsByAnchor.values()) {
      for (const draft of drafts) {
        spans.push({
          startVerse: draft.verseRef.startVerse,
          endVerse: draft.verseRef.endVerse,
        });
      }
    }
    for (const composers of editComposersByAnchor.values()) {
      for (const composer of composers) {
        spans.push({
          startVerse: composer.verseRef.startVerse,
          endVerse: composer.verseRef.endVerse,
        });
      }
    }
    return spans;
  }, [editComposersByAnchor, newDraftsByAnchor]);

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

  useEffect(() => {
    if (!passagePresenceDebugEnabled()) return;
    const groupKeys: string[] = [];
    const verseKinds: Array<{ verse: number; kind: string }> = [];
    for (const item of filteredVerses) {
      if (item.kind === "passageGroup") {
        const drafts = editorsInSpan(newDraftsByAnchor, verseSpanOfItem(item));
        groupKeys.push(draftGroupPresenceKey(item.anchorVerse, drafts));
      } else {
        verseKinds.push({
          verse: item.verseNumber,
          kind: singleVersePresenceKind({
            hostsOpenDraft:
              (newDraftsByAnchor.get(item.verseNumber) ?? []).length > 0,
            reenteringFromGroup: reenteringFromGroup.has(item.verseNumber),
            verseNumber: item.verseNumber,
            openDrafts: openDraftSpans,
            inPlaceRetarget: inPlaceRetargetActive,
          }),
        });
      }
    }
    const phase = inPlaceRetargetActive
      ? "retarget"
      : newDraftsByAnchor.size > 0
        ? "first-open"
        : reenteringFromGroup.size > 0
          ? "close"
          : "idle";
    logPassagePresence({
      phase,
      listPresenceMode,
      inPlaceRetargetActive,
      retargetingEditorKey,
      groupKeys,
      verseKinds,
    });
  }, [
    filteredVerses,
    inPlaceRetargetActive,
    listPresenceMode,
    newDraftsByAnchor,
    openDraftSpans,
    reenteringFromGroup,
    retargetingEditorKey,
  ]);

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
            <AnimatePresence initial={false} mode={listPresenceMode}>
              {filteredVerses.map((item) => {
                if (item.kind === "passageGroup") {
                  const {
                    newDrafts: draftsForAnchor,
                    editComposers: editComposersForAnchor,
                    savedEditOverrides: groupEditOverrides,
                    drafts,
                  } = rowDrafts.get(item) ?? NO_ROW_DRAFTS;
                  const ownsRetarget = groupUsesRetargetMotion(
                    [...draftsForAnchor, ...editComposersForAnchor],
                    retargetingEditorKey,
                    inPlaceRetargetActive,
                  );
                  const groupMotion = groupListPresenceMotion(
                    ownsRetarget,
                    reduceMotion,
                  );
                  const spanLayoutId =
                    ownsRetarget &&
                    (draftsForAnchor[0] || editComposersForAnchor[0])
                      ? draftSpanLayoutId(
                          (draftsForAnchor[0] ?? editComposersForAnchor[0])
                            .editorKey,
                        )
                      : undefined;
                  const groupPresenceKey = draftGroupPresenceKey(
                    item.anchorVerse,
                    [...draftsForAnchor, ...editComposersForAnchor],
                  );
                  return (
                    <motion.div
                      key={groupPresenceKey}
                      data-presence-kind={
                        ownsRetarget ? "draft-group" : "passage-group"
                      }
                      data-list-presence-mode={listPresenceMode}
                      data-presence-phase={
                        inPlaceRetargetActive ? "retarget" : "enter-exit"
                      }
                      data-span-layout-id={spanLayoutId}
                      layout={
                        inPlaceRetargetActive || groupMotion.layout
                          ? true
                          : undefined
                      }
                      layoutId={spanLayoutId}
                      initial={groupMotion.initial}
                      animate={groupMotion.animate}
                      exit={groupMotion.exit}
                      transition={listItemTransition(
                        groupMotion.transition,
                        inPlaceRetargetActive,
                        reduceMotion,
                      )}
                    >
                      <PassageRailPastHeadings
                        stroke={railPastHeadings(
                          item.verses[0]?.verseNumber,
                          Boolean(item.heading || item.subheading),
                        )}
                      >
                        {item.heading ? (
                          <AnimatePresence initial={false}>
                            {showSectionHeaders ? (
                              <SectionHeading
                                key={`heading-group-${item.anchorVerse}`}
                                title={item.heading}
                              />
                            ) : null}
                          </AnimatePresence>
                        ) : null}
                        {item.subheading ? (
                          <SectionHeading
                            key={`subheading-group-${item.anchorVerse}`}
                            title={item.subheading}
                            variant="sub"
                          />
                        ) : null}
                      </PassageRailPastHeadings>
                      <PassageGroupWithNotes
                        verses={item.verses}
                        passageNotes={item.passageNotes}
                        singleNotesByVerse={item.singleNotesByVerse}
                        currentChapter={currentChapter}
                        selectionBar={
                          selectionBarsByAnchor.get(item.anchorVerse) ?? null
                        }
                        hoveredSavedPassage={
                          hoveredSavedPassage &&
                          spansOverlap(
                            hoveredSavedPassage,
                            verseSpanOfItem(item),
                          )
                            ? hoveredSavedPassage
                            : null
                        }
                        passageRailByVerse={railMarks}
                        highlightsByVerse={highlightsByVerse}
                        onCreateHighlight={onCreateHighlight}
                        onDeleteHighlight={onDeleteHighlight}
                        onRecolorHighlight={onRecolorHighlight}
                        closedPassageGroups={item.closedPassageGroups}
                        openVerseKeys={openVerseKeys}
                        editingNoteIds={editingNoteIds}
                        draftsForAnchor={draftsForAnchor}
                        editComposersForAnchor={editComposersForAnchor}
                        onRetargetNewDraft={retargetNewDraft}
                        onRetargetEditNote={retargetEditNote}
                        retargetingEditorKey={retargetingEditorKey}
                        inPlaceRetargetActive={inPlaceRetargetActive}
                        savedEditOverrides={groupEditOverrides}
                        drafts={drafts}
                        focusDistance={
                          focusDistanceByKey.get(
                            `passage-group-${item.anchorVerse}`,
                          ) ?? null
                        }
                        onOpenPassageNotes={switchPassage}
                        onOpenVerseNotes={openVerseNotes}
                        onCloseVerseNotes={closeVerseNotes}
                        onAddNote={handleAddNote}
                        onEditNote={startEditingNote}
                        onDelete={handleDelete}
                        onSaveEdit={handleSaveEdit}
                        onSaveNew={handleSaveNew}
                        onCancelEditor={cancelEditor}
                        onEditorDirtyChange={notifyEditorDirty}
                        onEditorFocus={handleEditorFocus}
                        onStartCreatingPassageNote={startCreatingPassageNote}
                        onNoteDeleteCleanup={handleNoteDeleteCleanup}
                        onPassageBubbleMouseEnter={
                          handlePassageBubbleMouseEnter
                        }
                        onPassageBubbleMouseLeave={
                          handlePassageBubbleMouseLeave
                        }
                        onCollapse={closeNotesInSpan}
                      />
                    </motion.div>
                  );
                }

                const passageAnchor = verseToPassageAnchor.get(
                  item.verseNumber,
                );
                const isPassageRangeActive = isInHoveredPassageNote(
                  item.verseNumber,
                );
                const isNoteBubbleHovered =
                  hoveredSingleBubble === item.verseNumber;
                const isReentering = reenteringFromGroup.has(item.verseNumber);

                const {
                  newDrafts: draftsForVerse,
                  editComposers: editComposersForVerse,
                  savedEditOverrides: verseEditOverrides,
                  drafts,
                } = rowDrafts.get(item) ?? NO_ROW_DRAFTS;
                const presenceKind = singleVersePresenceKind({
                  hostsOpenDraft:
                    draftsForVerse.length > 0 ||
                    editComposersForVerse.length > 0,
                  reenteringFromGroup: isReentering,
                  verseNumber: item.verseNumber,
                  openDrafts: openDraftSpans,
                  inPlaceRetarget: inPlaceRetargetActive,
                });
                const verseMotion = singleVersePresenceMotion(
                  presenceKind,
                  reduceMotion,
                );
                const spanLayoutId =
                  presenceKind === "draft-host" &&
                  (draftsForVerse[0] || editComposersForVerse[0])
                    ? draftSpanLayoutId(
                        (draftsForVerse[0] ?? editComposersForVerse[0])
                          .editorKey,
                      )
                    : undefined;
                const railStrokePastHeadings = railPastHeadings(
                  item.verseNumber,
                  Boolean(item.heading || item.subheading),
                );

                return (
                  <motion.div
                    key={item.verseNumber}
                    data-presence-kind={presenceKind}
                    data-list-presence-mode={listPresenceMode}
                    data-span-layout-id={spanLayoutId}
                    layout={
                      inPlaceRetargetActive || verseMotion.layout
                        ? true
                        : undefined
                    }
                    layoutId={spanLayoutId}
                    initial={verseMotion.initial}
                    animate={verseMotion.animate}
                    exit={verseMotion.exit}
                    transition={listItemTransition(
                      verseMotion.transition,
                      inPlaceRetargetActive,
                      reduceMotion,
                    )}
                  >
                    <PassageRailPastHeadings stroke={railStrokePastHeadings}>
                      {item.heading ? (
                        <AnimatePresence initial={false}>
                          {showSectionHeaders ? (
                            <SectionHeading
                              key={`heading-${item.verseNumber}`}
                              title={item.heading}
                            />
                          ) : null}
                        </AnimatePresence>
                      ) : null}
                      {item.subheading ? (
                        <SectionHeading
                          key={`subheading-${item.verseNumber}`}
                          title={item.subheading}
                          variant="sub"
                        />
                      ) : null}
                    </PassageRailPastHeadings>
                    <VerseRowWithNotes
                      verseNumber={item.verseNumber}
                      text={item.text}
                      midHeadings={item.midHeadings}
                      currentChapter={currentChapter}
                      selectedVerses={selectedVerses}
                      isInSelectionRange={isInSelection(item.verseNumber)}
                      isPassageSelection={
                        passageDraftVerses.has(item.verseNumber) ||
                        isPassageSelection
                      }
                      singleNotes={item.singleNotes}
                      passageNotes={item.passageNotes}
                      passageAnchor={passageAnchor}
                      isPassageRangeActive={isPassageRangeActive}
                      isNoteBubbleHovered={isNoteBubbleHovered}
                      openVerseKeys={openVerseKeys}
                      openPassageKeys={openPassageKeys}
                      draftsForThisAnchor={draftsForVerse}
                      editComposersForThisAnchor={editComposersForVerse}
                      retargetingEditorKey={retargetingEditorKey}
                      savedEditOverrides={verseEditOverrides}
                      editingNoteIds={editingNoteIds}
                      isFocusTarget={
                        hasFocusRange
                          ? item.verseNumber >= focusRange!.startVerse &&
                            item.verseNumber <= focusRange!.endVerse
                          : false
                      }
                      focusDistance={
                        focusDistanceByKey.get(String(item.verseNumber)) ?? null
                      }
                      highlights={highlightsByVerse.get(item.verseNumber)}
                      forceAddButtonVisible={
                        forceAddButtonVisible && item.verseNumber === 1
                      }
                      addNoteTourId={
                        item.verseNumber === 1 ? "passage-add-note" : undefined
                      }
                      rowTourId={
                        item.verseNumber >= FOCUS_MODE_SPOTLIGHT_VERSE_START &&
                        item.verseNumber <= FOCUS_MODE_SPOTLIGHT_VERSE_END
                          ? `passage-verse-${item.verseNumber}`
                          : undefined
                      }
                      passageHeart={heartsByVerse.get(item.verseNumber) ?? null}
                      isInHoveredSavedPassage={isInHoveredSavedPassage(
                        item.verseNumber,
                      )}
                      savedPassagesAtAnchor={savedPassagesByAnchor.get(
                        item.verseNumber,
                      )}
                      passageRail={railMarksByRow.get(item.verseNumber) ?? null}
                      drafts={drafts}
                      actions={rowActions}
                    />
                  </motion.div>
                );
              })}
            </AnimatePresence>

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
