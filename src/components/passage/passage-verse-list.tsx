import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "framer-motion";
import { passageHoverSpanForNotes } from "@/components/notes/model/note-model";
import {
  FOCUS_MODE_SPOTLIGHT_VERSE_END,
  FOCUS_MODE_SPOTLIGHT_VERSE_START,
} from "@/components/tutorial/focus-mode-tour";
import type { HighlightRange } from "@/lib/highlight-utils";
import {
  logPassagePresence,
  passagePresenceDebugEnabled,
} from "@/lib/dev-passage-presence-logger";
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
import { editorViews } from "./hooks/passage-note-editors";
import {
  editorsInSpan,
  spanHasVerse,
  spansOverlap,
  type VerseSpan,
} from "./hooks/passage-note-groups";
import type { useChapterHearts } from "./hooks/use-chapter-hearts";
import type { PassageNotesInteraction } from "./hooks/use-passage-notes-interaction";
import type { VerseRowActions } from "./hooks/use-verse-row-actions";
import { PassageRailPastHeadings } from "./passage-heart-rail";
import { useRowDrafts, type RowDrafts } from "./passage-row-drafts";
import { verseSpanOfItem, type VerseItem } from "./passage-verse-items";
import { SectionHeading } from "./section-heading";
import { PassageGroupWithNotes } from "./view/passage-group-with-notes";
import {
  VerseRowWithNotes,
  type CurrentChapter,
} from "./view/verse-row-with-notes";

const EMPTY_FOCUS_MAP = new Map<string, number | null>();

type NotesState = Pick<
  PassageNotesInteraction,
  | "selectedVerses"
  | "passageDraftVerses"
  | "isInSelection"
  | "isPassageSelection"
  | "verseToPassageAnchor"
  | "passageNotesByAnchor"
  | "hoveredPassageBubble"
  | "hoveredSingleBubble"
  | "openVerseKeys"
  | "openPassageKeys"
  | "openEditors"
  | "editingNoteIds"
  | "currentFocusTarget"
  | "retargetingEditorKey"
  | "inPlaceRetargetActive"
>;

type HeartsState = Pick<
  ReturnType<typeof useChapterHearts>,
  | "hoveredSavedPassage"
  | "railMarks"
  | "railMarksByRow"
  | "railPastHeadings"
  | "savedPassagesByAnchor"
  | "heartsByVerse"
  | "selectionBarsByAnchor"
>;

interface PassageVerseListProps extends NotesState, HeartsState {
  items: VerseItem[];
  currentChapter: CurrentChapter;
  showSectionHeaders: boolean;
  isFocusMode: boolean;
  focusRange: VerseSpan | null;
  reenteringFromGroup: Set<number>;
  highlightsByVerse: Map<number, HighlightRange[]>;
  forceAddButtonVisible: boolean;
  /** Shared by every row, and the same object on every render. */
  actions: VerseRowActions;
  onSwitchPassage: (verseNumber: number) => void;
  onCloseNotesInSpan: (span: VerseSpan) => void;
}

/**
 * Renders one row again when its own drafts change, without the list. A row
 * that is animating out keeps the drafts it had, so its editor fades with it.
 */
function WithRowDrafts({
  item,
  children,
}: {
  item: VerseItem;
  children: (rowDrafts: RowDrafts) => ReactNode;
}) {
  const isPresent = useIsPresent();
  const latest = useRowDrafts(item);
  const [shown, setShown] = useState(latest);
  if (isPresent && shown !== latest) setShown(latest);
  return children(isPresent ? latest : shown);
}

/**
 * The chapter's verse rows and open passage blocks, top to bottom.
 *
 * Every render of the list renders each row's animation wrapper, so no prop
 * may change on a keystroke. `openEditors` holds the text each editor was
 * opened with; the text typed since then reaches the rows through
 * `RowDraftsContext`.
 */
export const PassageVerseList = memo(function PassageVerseList({
  items,
  currentChapter,
  showSectionHeaders,
  isFocusMode,
  focusRange,
  reenteringFromGroup,
  highlightsByVerse,
  forceAddButtonVisible,
  actions,
  onSwitchPassage,
  onCloseNotesInSpan,
  selectedVerses,
  passageDraftVerses,
  isInSelection,
  isPassageSelection,
  verseToPassageAnchor,
  passageNotesByAnchor,
  hoveredPassageBubble,
  hoveredSingleBubble,
  openVerseKeys,
  openPassageKeys,
  openEditors,
  editingNoteIds,
  currentFocusTarget,
  retargetingEditorKey,
  inPlaceRetargetActive,
  hoveredSavedPassage,
  railMarks,
  railMarksByRow,
  railPastHeadings,
  savedPassagesByAnchor,
  heartsByVerse,
  selectionBarsByAnchor,
}: PassageVerseListProps) {
  const { newDraftsByAnchor, editComposersByAnchor, savedEditOverrides } =
    useMemo(() => editorViews(openEditors), [openEditors]);

  const hoveredPassageNoteRange = useMemo(() => {
    if (hoveredPassageBubble === null) return null;
    return passageHoverSpanForNotes(
      passageNotesByAnchor.get(hoveredPassageBubble) ?? [],
      savedEditOverrides,
    );
  }, [hoveredPassageBubble, passageNotesByAnchor, savedEditOverrides]);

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
    const focusedIndex = items.findIndex((item) =>
      spanHasVerse(verseSpanOfItem(item), targetVerse),
    );

    if (focusedIndex === -1) return EMPTY_FOCUS_MAP;

    const map = new Map<string, number | null>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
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
    items,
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

  useEffect(() => {
    if (!passagePresenceDebugEnabled()) return;
    const groupKeys: string[] = [];
    const verseKinds: Array<{ verse: number; kind: string }> = [];
    for (const item of items) {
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
    items,
    inPlaceRetargetActive,
    listPresenceMode,
    newDraftsByAnchor,
    openDraftSpans,
    reenteringFromGroup,
    retargetingEditorKey,
  ]);

  return (
    <AnimatePresence initial={false} mode={listPresenceMode}>
      {items.map((item) => {
        const span = verseSpanOfItem(item);
        const openHere = [
          ...editorsInSpan(newDraftsByAnchor, span),
          ...editorsInSpan(editComposersByAnchor, span),
        ];
        const openEditorLayoutId = openHere[0]
          ? draftSpanLayoutId(openHere[0].editorKey)
          : undefined;

        if (item.kind === "passageGroup") {
          const ownsRetarget = groupUsesRetargetMotion(
            openHere,
            retargetingEditorKey,
            inPlaceRetargetActive,
          );
          const groupMotion = groupListPresenceMotion(
            ownsRetarget,
            reduceMotion,
          );
          const spanLayoutId = ownsRetarget ? openEditorLayoutId : undefined;
          return (
            <motion.div
              key={draftGroupPresenceKey(item.anchorVerse, openHere)}
              data-presence-kind={
                ownsRetarget ? "draft-group" : "passage-group"
              }
              data-list-presence-mode={listPresenceMode}
              data-presence-phase={
                inPlaceRetargetActive ? "retarget" : "enter-exit"
              }
              data-span-layout-id={spanLayoutId}
              layout={
                inPlaceRetargetActive || groupMotion.layout ? true : undefined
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
              <WithRowDrafts item={item}>
                {(rowDrafts) => (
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
                      spansOverlap(hoveredSavedPassage, span)
                        ? hoveredSavedPassage
                        : null
                    }
                    passageRailByVerse={railMarks}
                    highlightsByVerse={highlightsByVerse}
                    onCreateHighlight={actions.handleCreateHighlight}
                    onDeleteHighlight={actions.handleDeleteHighlight}
                    onRecolorHighlight={actions.handleRecolorHighlight}
                    closedPassageGroups={item.closedPassageGroups}
                    openVerseKeys={openVerseKeys}
                    editingNoteIds={editingNoteIds}
                    draftsForAnchor={rowDrafts.newDrafts}
                    editComposersForAnchor={rowDrafts.editComposers}
                    onRetargetNewDraft={actions.retargetNewDraft}
                    onRetargetEditNote={actions.retargetEditNote}
                    retargetingEditorKey={retargetingEditorKey}
                    inPlaceRetargetActive={inPlaceRetargetActive}
                    savedEditOverrides={rowDrafts.savedEditOverrides}
                    drafts={rowDrafts.drafts}
                    focusDistance={
                      focusDistanceByKey.get(
                        `passage-group-${item.anchorVerse}`,
                      ) ?? null
                    }
                    onOpenPassageNotes={onSwitchPassage}
                    onOpenVerseNotes={actions.openVerseNotes}
                    onCloseVerseNotes={actions.closeVerseNotes}
                    onAddNote={actions.handleAddNote}
                    onEditNote={actions.startEditingNote}
                    onDelete={actions.handleDelete}
                    onSaveEdit={actions.handleSaveEdit}
                    onSaveNew={actions.handleSaveNew}
                    onCancelEditor={actions.cancelEditor}
                    onEditorDirtyChange={actions.notifyEditorDirty}
                    onEditorFocus={actions.handleEditorFocus}
                    onStartCreatingPassageNote={
                      actions.startCreatingPassageNote
                    }
                    onNoteDeleteCleanup={actions.handleNoteDeleteCleanup}
                    onPassageBubbleMouseEnter={
                      actions.handlePassageBubbleMouseEnter
                    }
                    onPassageBubbleMouseLeave={
                      actions.handlePassageBubbleMouseLeave
                    }
                    onCollapse={onCloseNotesInSpan}
                  />
                )}
              </WithRowDrafts>
            </motion.div>
          );
        }

        const { verseNumber } = item;
        const presenceKind = singleVersePresenceKind({
          hostsOpenDraft: openHere.length > 0,
          reenteringFromGroup: reenteringFromGroup.has(verseNumber),
          verseNumber,
          openDrafts: openDraftSpans,
          inPlaceRetarget: inPlaceRetargetActive,
        });
        const verseMotion = singleVersePresenceMotion(
          presenceKind,
          reduceMotion,
        );
        const spanLayoutId =
          presenceKind === "draft-host" ? openEditorLayoutId : undefined;

        return (
          <motion.div
            key={verseNumber}
            data-presence-kind={presenceKind}
            data-list-presence-mode={listPresenceMode}
            data-span-layout-id={spanLayoutId}
            layout={
              inPlaceRetargetActive || verseMotion.layout ? true : undefined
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
            <PassageRailPastHeadings
              stroke={railPastHeadings(
                verseNumber,
                Boolean(item.heading || item.subheading),
              )}
            >
              {item.heading ? (
                <AnimatePresence initial={false}>
                  {showSectionHeaders ? (
                    <SectionHeading
                      key={`heading-${verseNumber}`}
                      title={item.heading}
                    />
                  ) : null}
                </AnimatePresence>
              ) : null}
              {item.subheading ? (
                <SectionHeading
                  key={`subheading-${verseNumber}`}
                  title={item.subheading}
                  variant="sub"
                />
              ) : null}
            </PassageRailPastHeadings>
            <WithRowDrafts item={item}>
              {(rowDrafts) => (
                <VerseRowWithNotes
                  verseNumber={verseNumber}
                  text={item.text}
                  midHeadings={item.midHeadings}
                  currentChapter={currentChapter}
                  selectedVerses={selectedVerses}
                  isInSelectionRange={isInSelection(verseNumber)}
                  isPassageSelection={
                    passageDraftVerses.has(verseNumber) || isPassageSelection
                  }
                  singleNotes={item.singleNotes}
                  passageNotes={item.passageNotes}
                  passageAnchor={verseToPassageAnchor.get(verseNumber)}
                  isPassageRangeActive={
                    hoveredPassageNoteRange !== null &&
                    spanHasVerse(hoveredPassageNoteRange, verseNumber)
                  }
                  isNoteBubbleHovered={hoveredSingleBubble === verseNumber}
                  openVerseKeys={openVerseKeys}
                  openPassageKeys={openPassageKeys}
                  draftsForThisAnchor={rowDrafts.newDrafts}
                  editComposersForThisAnchor={rowDrafts.editComposers}
                  retargetingEditorKey={retargetingEditorKey}
                  savedEditOverrides={rowDrafts.savedEditOverrides}
                  editingNoteIds={editingNoteIds}
                  isFocusTarget={
                    focusRange !== null && spanHasVerse(focusRange, verseNumber)
                  }
                  focusDistance={
                    focusDistanceByKey.get(String(verseNumber)) ?? null
                  }
                  highlights={highlightsByVerse.get(verseNumber)}
                  forceAddButtonVisible={
                    forceAddButtonVisible && verseNumber === 1
                  }
                  addNoteTourId={
                    verseNumber === 1 ? "passage-add-note" : undefined
                  }
                  rowTourId={
                    verseNumber >= FOCUS_MODE_SPOTLIGHT_VERSE_START &&
                    verseNumber <= FOCUS_MODE_SPOTLIGHT_VERSE_END
                      ? `passage-verse-${verseNumber}`
                      : undefined
                  }
                  passageHeart={heartsByVerse.get(verseNumber) ?? null}
                  isInHoveredSavedPassage={
                    hoveredSavedPassage !== null &&
                    spanHasVerse(hoveredSavedPassage, verseNumber)
                  }
                  savedPassagesAtAnchor={savedPassagesByAnchor.get(verseNumber)}
                  passageRail={railMarksByRow.get(verseNumber) ?? null}
                  drafts={rowDrafts.drafts}
                  actions={actions}
                />
              )}
            </WithRowDrafts>
          </motion.div>
        );
      })}
    </AnimatePresence>
  );
});
