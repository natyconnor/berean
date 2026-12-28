import { memo, useCallback, useMemo, useState } from "react";
import { motion, LayoutGroup } from "framer-motion";
import type { Id } from "../../../../convex/_generated/dataModel";
import { VerseTextPane } from "./verse-text-pane";
import { DockedNoteEditors } from "./docked-note-editors";
import { NOTES_COLUMN_ATTRIBUTE, VERSE_ROW_ATTRIBUTE } from "./drag-open-notes";
import { VerseNotes } from "../verse-notes";
import { PassageNotesBubble } from "../passage-notes-bubble";
import {
  draftRingKindForVerse,
  editDraftNoteIds,
  type PersistableDraft,
} from "@/lib/note-draft";
import { cn } from "@/lib/utils";
import type {
  EditComposerAtAnchor,
  NewDraftAtAnchor,
  SavedEditOverride,
} from "../hooks/use-passage-notes-ui-state";
import type { VerseRowActions } from "../hooks/use-verse-row-actions";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type {
  HighlightRange,
  VerseHeadingAtOffset,
} from "@/lib/highlight-utils";
import { LAYOUT_CORRECTION_TRANSITION } from "../note-animation-config";
import { PASSAGE_COLUMNS_CLASS } from "../passage-columns";
import { sameRowProps } from "../passage-row-drafts";
import { Heart } from "lucide-react";
import { formatSpanTitle } from "@/lib/memorize-target";
import type { PassageHeartControl } from "../verse-row";
import { UnheartMemorizingDialog } from "../unheart-memorizing-dialog";
import { PassageRailGutter, type PassageRailMark } from "../passage-heart-rail";

/** A hearted range in the left gutter, level with its first verse. */
export interface SavedPassageAtAnchor {
  startVerse: number;
  endVerse: number;
  /** Unhearting would stop memorizing, so the pill asks the memorizing confirm. */
  stopsMemorizing?: boolean;
  /** Set when clicking the pill offers Memorize or Unheart instead of unhearting. */
  onOfferChoices?: (anchor: HTMLElement) => void;
}

const SavedPassagePill = memo(function SavedPassagePill({
  startVerse,
  endVerse,
  stopsMemorizing = false,
  onOfferChoices,
  reference,
  onHoverEnter,
  onHoverLeave,
  onToggleSavedPassage,
}: SavedPassageAtAnchor & {
  reference: string;
  onHoverEnter: (startVerse: number, endVerse: number) => void;
  onHoverLeave: () => void;
  onToggleSavedPassage: (startVerse: number, endVerse: number) => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Nothing to confirm once memorizing stopped, such as on another device.
  if (confirmOpen && !stopsMemorizing) setConfirmOpen(false);
  const offerChoices = stopsMemorizing ? undefined : onOfferChoices;

  return (
    <>
      <button
        type="button"
        className={cn(
          "group relative inline-flex max-w-none shrink-0 flex-nowrap items-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-red-300/60 bg-white/90 px-1.5 py-0.5 shadow-sm backdrop-blur-sm transition-colors",
          "hover:border-red-400/80",
          "dark:border-red-500/40 dark:bg-neutral-900/80 dark:hover:border-red-400/60",
        )}
        onMouseEnter={() => onHoverEnter(startVerse, endVerse)}
        onMouseLeave={onHoverLeave}
        onClick={(e) => {
          e.stopPropagation();
          if (stopsMemorizing) setConfirmOpen(true);
          else if (offerChoices) offerChoices(e.currentTarget);
          else onToggleSavedPassage(startVerse, endVerse);
        }}
        aria-label={`Hearted passage: verses ${startVerse}–${endVerse}. ${
          offerChoices ? "Memorize or unheart" : "Click to remove."
        }`}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-br from-red-400/35 via-rose-200/45 to-amber-50/30 opacity-0 transition-opacity duration-300 ease-out group-hover:opacity-100 dark:from-red-600/45 dark:via-red-950/55 dark:to-neutral-950/40"
        />
        <span className="relative z-10 flex shrink-0 flex-nowrap items-center gap-1">
          <Heart className="h-3 w-3 shrink-0 fill-red-500 text-red-500 dark:fill-red-400 dark:text-red-400" />
          <span className="whitespace-nowrap text-[10px] font-medium leading-none tabular-nums text-muted-foreground">
            {startVerse}–{endVerse}
          </span>
        </span>
      </button>
      {stopsMemorizing ? (
        <UnheartMemorizingDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          onConfirm={() => onToggleSavedPassage(startVerse, endVerse)}
          reference={reference}
        />
      ) : null}
    </>
  );
});

export interface CurrentChapter {
  book: string;
  chapter: number;
}

export interface VerseRowWithNotesProps {
  verseNumber: number;
  text: string;
  midHeadings?: VerseHeadingAtOffset[];
  currentChapter?: CurrentChapter;

  selectedVerses: Set<number>;
  isInSelectionRange: boolean;
  isPassageSelection: boolean;

  singleNotes: NoteWithRef[];
  passageNotes: NoteWithRef[];
  passageAnchor: number | undefined;

  isPassageRangeActive: boolean;
  isNoteBubbleHovered: boolean;

  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  draftsForThisAnchor: NewDraftAtAnchor[];
  editComposersForThisAnchor?: EditComposerAtAnchor[];
  retargetingEditorKey?: string | null;
  savedEditOverrides?: Map<Id<"notes">, SavedEditOverride>;
  editingNoteIds: Set<Id<"notes">>;
  isFocusTarget?: boolean;
  focusDistance?: number | null;
  /** Saved drafts on this verse or its notes (`draftsByRow`). Drives rings. */
  drafts?: PersistableDraft[];

  highlights?: HighlightRange[];
  forceAddButtonVisible?: boolean;
  addNoteTourId?: string;
  rowTourId?: string;
  passageHeart?: PassageHeartControl | null;
  isInHoveredSavedPassage?: boolean;
  savedPassagesAtAnchor?: SavedPassageAtAnchor[];
  /** This verse's part of a memorized passage's heart and rail. */
  passageRail?: PassageRailMark | null;

  /** Shared by every row, and the same object on every render. */
  actions: VerseRowActions;
}

export const VerseRowWithNotes = memo(function VerseRowWithNotes({
  verseNumber,
  text,
  midHeadings,
  currentChapter,
  selectedVerses,
  isInSelectionRange,
  isPassageSelection,
  singleNotes,
  passageNotes,
  passageAnchor,
  isPassageRangeActive,
  isNoteBubbleHovered,
  openVerseKeys,
  openPassageKeys,
  draftsForThisAnchor,
  editComposersForThisAnchor = [],
  retargetingEditorKey = null,
  savedEditOverrides,
  editingNoteIds,
  isFocusTarget = false,
  focusDistance = null,
  drafts,
  highlights,
  forceAddButtonVisible = false,
  addNoteTourId,
  rowTourId,
  passageHeart = null,
  isInHoveredSavedPassage = false,
  savedPassagesAtAnchor,
  passageRail = null,
  actions,
}: VerseRowWithNotesProps) {
  const [isExitingSingleNote, setIsExitingSingleNote] = useState(false);
  const [isExitingPassageNote, setIsExitingPassageNote] = useState(false);

  const draftRing = draftRingKindForVerse(drafts ?? [], verseNumber);
  const editDraftIds = useMemo(() => editDraftNoteIds(drafts ?? []), [drafts]);

  const isPassageAnchor = passageNotes.length > 0;
  const isInPassageRange = passageAnchor !== undefined && !isPassageAnchor;

  const isVerseOpen = openVerseKeys.has(verseNumber);
  const isPassageOpen = openPassageKeys.has(verseNumber);
  const visibleSingleNotes = useMemo(() => {
    if (editingNoteIds.size === 0) return singleNotes;
    return singleNotes.filter((note) => {
      if (!editingNoteIds.has(note.noteId)) return true;
      const override = savedEditOverrides?.get(note.noteId)?.verseRef;
      if (!override) return true;
      return override.startVerse === override.endVerse;
    });
  }, [editingNoteIds, savedEditOverrides, singleNotes]);

  const dockedEditComposers = editComposersForThisAnchor.filter(
    (composer) =>
      !visibleSingleNotes.some((note) => note.noteId === composer.noteId) &&
      !passageNotes.some((note) => note.noteId === composer.noteId),
  );
  const isCreatingHere =
    draftsForThisAnchor.length > 0 || dockedEditComposers.length > 0;

  const isEditingSingleHere =
    editingNoteIds.size > 0 &&
    visibleSingleNotes.some((note) => editingNoteIds.has(note.noteId));
  const isEditingPassageHere =
    editingNoteIds.size > 0 &&
    passageNotes.some((note) => editingNoteIds.has(note.noteId));

  const hasBothNoteTypes =
    visibleSingleNotes.length > 0 && passageNotes.length > 0;
  const useSideBySide = hasBothNoteTypes && !isCreatingHere;
  const showVerseAsPill =
    useSideBySide && isPassageOpen && (isVerseOpen || isEditingSingleHere);
  const showPassageAsPill =
    useSideBySide && !isPassageOpen && (isVerseOpen || isEditingSingleHere);
  const showPassageCompact =
    useSideBySide && !isPassageOpen && !showPassageAsPill;

  const isExpanded =
    isVerseOpen ||
    isPassageOpen ||
    isCreatingHere ||
    isEditingSingleHere ||
    isEditingPassageHere;

  const handleCollapseVerse = useCallback(() => {
    if (isVerseOpen) actions.closeVerseNotes(verseNumber);
    if (isPassageOpen) actions.closePassageNotes(verseNumber);
    for (const draft of draftsForThisAnchor) {
      actions.cancelEditor(draft.editorKey);
    }
    for (const composer of dockedEditComposers) {
      actions.cancelEditor(composer.editorKey);
    }
  }, [
    isVerseOpen,
    isPassageOpen,
    verseNumber,
    draftsForThisAnchor,
    dockedEditComposers,
    actions,
  ]);

  const focusDimStyle = useMemo(() => {
    if (focusDistance === null) return undefined;
    if (focusDistance === 0) return { opacity: 1, filter: "none" } as const;
    if (focusDistance === 1)
      return { opacity: 0.55, filter: "blur(0.4px)" } as const;
    if (focusDistance === 2)
      return { opacity: 0.3, filter: "blur(0.8px)" } as const;
    return { opacity: 0.12, filter: "blur(1.2px)" } as const;
  }, [focusDistance]);

  const isFocusDimmed = focusDistance !== null && focusDistance > 0;

  const passageNoteJsx =
    passageNotes.length > 0 || isExitingPassageNote ? (
      <motion.div
        layout="position"
        transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
        className={cn(
          useSideBySide &&
            (isPassageOpen
              ? "flex-1 min-w-[260px]"
              : showPassageAsPill
                ? "shrink-0"
                : "w-[180px] shrink-0"),
        )}
      >
        <PassageNotesBubble
          notes={passageNotes}
          isOpen={isPassageOpen}
          isGlowing={isPassageRangeActive}
          isPill={showPassageAsPill}
          compact={showPassageCompact}
          currentChapter={currentChapter}
          editingNoteIds={editingNoteIds}
          editDraftNoteIds={editDraftIds}
          savedEditOverrides={savedEditOverrides}
          onRetargetVerse={actions.retargetEditNote}
          onSaveEdit={actions.handleSaveEdit}
          onCancelEdit={(noteId) => actions.cancelEditor(`edit:${noteId}`)}
          onEditorDirtyChange={(noteId, isDirty) =>
            actions.notifyEditorDirty(`edit:${noteId}`, isDirty)
          }
          onOpen={() => actions.openPassageNotes(verseNumber)}
          onClose={() => actions.closePassageNotes(verseNumber)}
          onEdit={(noteId: Id<"notes">) => {
            const note = passageNotes.find((n) => n.noteId === noteId);
            if (note)
              actions.startEditingNote(
                noteId,
                note.verseRef,
                verseNumber,
                true,
              );
          }}
          onDelete={actions.handleDelete}
          onAddNote={() =>
            actions.startCreatingPassageNote({
              book: passageNotes[0].verseRef.book,
              chapter: passageNotes[0].verseRef.chapter,
              startVerse: passageNotes[0].verseRef.startVerse,
              endVerse: passageNotes[0].verseRef.endVerse,
            })
          }
          onLastNoteDeletedAfterExit={(noteId) =>
            actions.handleNoteDeleteCleanup(noteId, verseNumber, true)
          }
          onExitingLastChange={setIsExitingPassageNote}
          onMouseEnter={() =>
            actions.handlePassageBubbleMouseEnter(verseNumber)
          }
          onMouseLeave={actions.handlePassageBubbleMouseLeave}
        />
      </motion.div>
    ) : null;

  return (
    // LayoutGroup scopes all layout animations to this single verse row so
    // that a layout change in row N never triggers layout corrections in row M.
    <LayoutGroup id={`verse-row-${verseNumber}`}>
      <div
        {...{ [VERSE_ROW_ATTRIBUTE]: verseNumber }}
        className={cn(
          "relative overflow-visible hover:z-30 focus-within:z-30",
          "grid items-start",
          PASSAGE_COLUMNS_CLASS,
          isExpanded && "min-h-[240px]",
          "transition-[margin,opacity,filter] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]",
          isExpanded && "my-3",
          isFocusDimmed && "pointer-events-none",
        )}
        style={focusDimStyle}
      >
        {passageRail ? <PassageRailGutter mark={passageRail} /> : null}
        {savedPassagesAtAnchor && savedPassagesAtAnchor.length > 0 && (
          <div
            className={cn(
              "pointer-events-auto absolute right-full z-20 mr-2 flex flex-col items-end gap-1",
              passageRail?.heart ? "top-[42px]" : "top-1/2 -translate-y-1/2",
            )}
          >
            {savedPassagesAtAnchor.map((span) => (
              <SavedPassagePill
                key={`${span.startVerse}-${span.endVerse}`}
                startVerse={span.startVerse}
                endVerse={span.endVerse}
                stopsMemorizing={span.stopsMemorizing}
                onOfferChoices={span.onOfferChoices}
                reference={
                  currentChapter
                    ? formatSpanTitle({ ...currentChapter, ...span })
                    : `verses ${span.startVerse}–${span.endVerse}`
                }
                onHoverEnter={actions.handleSavedPassageHoverEnter}
                onHoverLeave={actions.handleSavedPassageHoverLeave}
                onToggleSavedPassage={actions.handleToggleSaved}
              />
            ))}
          </div>
        )}
        <motion.div
          layout="position"
          transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
          className="flex h-full min-w-0 flex-col"
        >
          <VerseTextPane
            verseNumber={verseNumber}
            text={text}
            midHeadings={midHeadings}
            selection={{
              isSelected: selectedVerses.has(verseNumber),
              isInSelectionRange,
              isPassageSelection,
            }}
            noteIndicator={{
              hasOwnNote: visibleSingleNotes.length > 0,
              isPassageAnchor,
              isInPassageRange,
              draftRing,
            }}
            hover={{
              isPassageRangeActive,
              isNoteBubbleHovered,
            }}
            focus={{
              isTarget: isFocusTarget,
            }}
            isExpanded={isExpanded}
            onCollapseVerse={handleCollapseVerse}
            highlights={highlights}
            onCreateHighlight={actions.handleCreateHighlight}
            onDeleteHighlight={actions.handleDeleteHighlight}
            onRecolorHighlight={actions.handleRecolorHighlight}
            forceAddButtonVisible={forceAddButtonVisible}
            book={currentChapter?.book}
            chapter={currentChapter?.chapter}
            addNoteTourId={addNoteTourId}
            rowTourId={rowTourId}
            passageHeart={passageHeart}
            isInHoveredSavedPassage={isInHoveredSavedPassage}
            handlers={{
              onAddNote: actions.handleAddNote,
              onMouseDown: actions.handleVerseMouseDown,
              onMouseEnter: actions.handleMouseEnter,
            }}
          />
        </motion.div>

        <motion.div
          layout="position"
          transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
          className={cn(
            "min-w-0 py-1 select-none",
            useSideBySide ? "flex gap-2 items-start" : "space-y-1.5",
          )}
          {...(isExpanded ? { "data-notes-open": "" } : {})}
          {...{ [NOTES_COLUMN_ATTRIBUTE]: "" }}
        >
          {visibleSingleNotes.length > 0 || isExitingSingleNote ? (
            <motion.div
              layout="position"
              transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
              className={cn(
                useSideBySide &&
                  (showVerseAsPill ? "shrink-0" : "flex-1 min-w-0"),
              )}
            >
              <VerseNotes
                notes={visibleSingleNotes}
                isOpen={isVerseOpen}
                isPill={showVerseAsPill}
                currentChapter={currentChapter}
                editingNoteIds={editingNoteIds}
                editDraftNoteIds={editDraftIds}
                savedEditOverrides={savedEditOverrides}
                onRetargetVerse={actions.retargetEditNote}
                onSaveEdit={actions.handleSaveEdit}
                onCancelEdit={(noteId) =>
                  actions.cancelEditor(`edit:${noteId}`)
                }
                onEditorDirtyChange={(noteId, isDirty) =>
                  actions.notifyEditorDirty(`edit:${noteId}`, isDirty)
                }
                onEditorFocus={(noteId) =>
                  actions.handleEditorFocus(`edit:${noteId}`)
                }
                onOpen={() => actions.openVerseNotes(verseNumber)}
                onClose={() => actions.closeVerseNotes(verseNumber)}
                onEdit={(noteId) => {
                  const note = visibleSingleNotes.find(
                    (n) => n.noteId === noteId,
                  );
                  if (note)
                    actions.startEditingNote(
                      noteId,
                      note.verseRef,
                      verseNumber,
                      false,
                    );
                }}
                onDelete={actions.handleDelete}
                onAddNote={() => actions.handleAddNote(verseNumber)}
                onLastNoteDeletedAfterExit={(noteId) =>
                  actions.handleNoteDeleteCleanup(noteId, verseNumber, false)
                }
                onExitingLastChange={setIsExitingSingleNote}
                onMouseEnter={() =>
                  actions.handleSingleBubbleMouseEnter(verseNumber)
                }
                onMouseLeave={actions.handleSingleBubbleMouseLeave}
              />
            </motion.div>
          ) : null}

          {passageNoteJsx}

          <DockedNoteEditors
            drafts={draftsForThisAnchor}
            editComposers={dockedEditComposers}
            retargetingEditorKey={retargetingEditorKey}
            currentChapter={currentChapter}
            actions={actions}
          />
        </motion.div>
      </div>
    </LayoutGroup>
  );
}, sameRowProps);
