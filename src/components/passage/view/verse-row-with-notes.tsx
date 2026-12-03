import { memo, useCallback, useMemo, useState } from "react";
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useReducedMotion,
} from "framer-motion";
import type { Id } from "../../../../convex/_generated/dataModel";
import { VerseTextPane } from "./verse-text-pane";
import { VerseNotes } from "../verse-notes";
import { PassageNotesBubble } from "../passage-notes-bubble";
import { NoteEditor } from "@/components/notes/note-editor";
import {
  draftRingKindForVerse,
  editDraftClientKey,
  editDraftNoteIds,
  newDraftClientKey,
  type PersistableDraft,
} from "@/lib/note-draft";
import { cn } from "@/lib/utils";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type {
  EditComposerAtAnchor,
  NewDraftAtAnchor,
  NewDraftSnapshot,
  SavedEditOverride,
} from "../hooks/use-passage-notes-ui-state";
import {
  draftComposerLayoutId,
  draftComposerMotionProps,
  draftDockLayoutGroupId,
} from "../draft-retarget-presence";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type {
  HighlightRange,
  VerseHeadingAtOffset,
} from "@/lib/highlight-utils";
import { LAYOUT_CORRECTION_TRANSITION } from "../note-animation-config";
import { passageColumnsClass } from "../passage-columns";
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
  viewMode?: "compose" | "read";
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
  onRetargetNewDraft?: (
    editorKey: string,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  onRetargetEditNote?: (
    noteId: Id<"notes">,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  retargetingEditorKey?: string | null;
  savedEditOverrides?: Map<Id<"notes">, SavedEditOverride>;
  editingNoteIds: Set<Id<"notes">>;
  isFocusTarget?: boolean;

  onAddNote: (verseNumber: number) => void;
  onMouseDown: (verseNumber: number) => void;
  onMouseEnter: (verseNumber: number) => void;
  onMouseLeave: () => void;
  onSingleBubbleMouseEnter: (verseNumber: number) => void;
  onSingleBubbleMouseLeave: () => void;
  onPassageBubbleMouseEnter: (verseNumber: number) => void;
  onPassageBubbleMouseLeave: () => void;
  onOpenVerseNotes: (verseNumber: number) => void;
  onCloseVerseNotes: (verseNumber: number) => void;
  onOpenPassageNotes: (verseNumber: number) => void;
  onClosePassageNotes: (verseNumber: number) => void;
  onEditNote: (
    noteId: Id<"notes">,
    verseRef: VerseRef,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  onDelete: (noteId: Id<"notes">) => Promise<void>;
  onSaveEdit: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  onSaveNew: (
    verseRef: VerseRef,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  onCancelEditor: (key: string) => void;
  onEditorDirtyChange: (key: string, isDirty: boolean) => void;
  onEditorFocus: (key: string) => void;
  onStartCreatingPassageNote: (verseRef: VerseRef) => void;
  onNoteDeleteCleanup: (
    noteId: Id<"notes">,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  focusDistance?: number | null;
  highlights?: HighlightRange[];
  onCreateHighlight?: (
    verse: number,
    startOffset: number,
    endOffset: number,
    color: string,
  ) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onRecolorHighlight?: (highlightId: string, color: string) => void;
  forceAddButtonVisible?: boolean;
  addNoteTourId?: string;
  rowTourId?: string;
  passageHeart?: PassageHeartControl | null;
  isInHoveredSavedPassage?: boolean;
  savedPassagesAtAnchor?: SavedPassageAtAnchor[];
  onSavedPassageHoverEnter?: (startVerse: number, endVerse: number) => void;
  onSavedPassageHoverLeave?: () => void;
  onToggleSavedPassage?: (startVerse: number, endVerse: number) => void;
  /** This verse's part of a memorized passage's heart and rail. */
  passageRail?: PassageRailMark | null;
  /** Merged server + local drafts for this chapter. Drives verse/range rings. */
  chapterDrafts?: PersistableDraft[];
}

export const VerseRowWithNotes = memo(function VerseRowWithNotes({
  verseNumber,
  text,
  midHeadings,
  viewMode = "compose",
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
  editingNoteIds,
  isFocusTarget = false,
  onAddNote,
  onMouseDown,
  onMouseEnter,
  onMouseLeave,
  onSingleBubbleMouseEnter,
  onSingleBubbleMouseLeave,
  onPassageBubbleMouseEnter,
  onPassageBubbleMouseLeave,
  onOpenVerseNotes,
  onCloseVerseNotes,
  onOpenPassageNotes,
  onClosePassageNotes,
  onEditNote,
  onDelete,
  onSaveEdit,
  onSaveNew,
  onCancelEditor,
  onEditorDirtyChange,
  onEditorFocus,
  onStartCreatingPassageNote,
  onNoteDeleteCleanup,
  focusDistance = null,
  highlights,
  onCreateHighlight,
  onDeleteHighlight,
  onRecolorHighlight,
  forceAddButtonVisible = false,
  addNoteTourId,
  rowTourId,
  passageHeart = null,
  isInHoveredSavedPassage = false,
  savedPassagesAtAnchor,
  onSavedPassageHoverEnter,
  onSavedPassageHoverLeave,
  onToggleSavedPassage,
  passageRail = null,
  onRetargetNewDraft,
  onRetargetEditNote,
  retargetingEditorKey = null,
  editComposersForThisAnchor = [],
  savedEditOverrides,
  chapterDrafts,
}: VerseRowWithNotesProps) {
  const reduceMotion = useReducedMotion() === true;
  const [isExitingSingleNote, setIsExitingSingleNote] = useState(false);
  const [isExitingPassageNote, setIsExitingPassageNote] = useState(false);

  const isReadMode = viewMode === "read";
  const draftRing = draftRingKindForVerse(chapterDrafts ?? [], verseNumber);
  const editDraftIds = useMemo(
    () => editDraftNoteIds(chapterDrafts ?? []),
    [chapterDrafts],
  );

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

  const isAnyOpen =
    isVerseOpen ||
    isPassageOpen ||
    isCreatingHere ||
    isEditingSingleHere ||
    isEditingPassageHere;

  const hasBothNoteTypes =
    visibleSingleNotes.length > 0 && passageNotes.length > 0;
  const useSideBySide = hasBothNoteTypes && !isCreatingHere;
  const showVerseAsPill =
    useSideBySide &&
    isPassageOpen &&
    (isVerseOpen || isReadMode || isEditingSingleHere);
  const showPassageAsPill =
    useSideBySide &&
    !isPassageOpen &&
    (isVerseOpen || isEditingSingleHere || isReadMode);
  const showPassageCompact =
    useSideBySide && !isPassageOpen && !showPassageAsPill;

  const isExpanded =
    isVerseOpen ||
    isPassageOpen ||
    isCreatingHere ||
    isEditingSingleHere ||
    isEditingPassageHere;

  const handleCollapseVerse = useCallback(() => {
    if (isVerseOpen) onCloseVerseNotes(verseNumber);
    if (isPassageOpen) onClosePassageNotes(verseNumber);
    for (const draft of draftsForThisAnchor) {
      onCancelEditor(draft.editorKey);
    }
    for (const composer of dockedEditComposers) {
      onCancelEditor(composer.editorKey);
    }
  }, [
    isVerseOpen,
    isPassageOpen,
    verseNumber,
    onCloseVerseNotes,
    onClosePassageNotes,
    draftsForThisAnchor,
    dockedEditComposers,
    onCancelEditor,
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
          viewMode={viewMode}
          isPill={showPassageAsPill}
          compact={showPassageCompact}
          currentChapter={currentChapter}
          editingNoteIds={editingNoteIds}
          editDraftNoteIds={editDraftIds}
          savedEditOverrides={savedEditOverrides}
          onRetargetVerse={onRetargetEditNote}
          onSaveEdit={onSaveEdit}
          onCancelEdit={(noteId) => onCancelEditor(`edit:${noteId}`)}
          onEditorDirtyChange={(noteId, isDirty) =>
            onEditorDirtyChange(`edit:${noteId}`, isDirty)
          }
          onOpen={() => onOpenPassageNotes(verseNumber)}
          onClose={() => onClosePassageNotes(verseNumber)}
          onEdit={(noteId: Id<"notes">) => {
            const note = passageNotes.find((n) => n.noteId === noteId);
            if (note) onEditNote(noteId, note.verseRef, verseNumber, true);
          }}
          onDelete={onDelete}
          onAddNote={() =>
            onStartCreatingPassageNote({
              book: passageNotes[0].verseRef.book,
              chapter: passageNotes[0].verseRef.chapter,
              startVerse: passageNotes[0].verseRef.startVerse,
              endVerse: passageNotes[0].verseRef.endVerse,
            })
          }
          onLastNoteDeletedAfterExit={(noteId) =>
            onNoteDeleteCleanup(noteId, verseNumber, true)
          }
          onExitingLastChange={setIsExitingPassageNote}
          onMouseEnter={() => onPassageBubbleMouseEnter(verseNumber)}
          onMouseLeave={onPassageBubbleMouseLeave}
        />
      </motion.div>
    ) : null;

  return (
    // LayoutGroup scopes all layout animations to this single verse row so
    // that a layout change in row N never triggers layout corrections in row M.
    <LayoutGroup id={`verse-row-${verseNumber}`}>
      <div
        className={cn(
          "relative overflow-visible hover:z-30 focus-within:z-30",
          "grid items-start",
          passageColumnsClass(isReadMode),
          isExpanded && "min-h-[240px]",
          "transition-[margin,opacity,filter] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]",
          isExpanded && "my-3",
          isFocusDimmed && "pointer-events-none",
        )}
        style={focusDimStyle}
      >
        {passageRail ? <PassageRailGutter mark={passageRail} /> : null}
        {savedPassagesAtAnchor &&
          savedPassagesAtAnchor.length > 0 &&
          onSavedPassageHoverEnter &&
          onSavedPassageHoverLeave &&
          onToggleSavedPassage && (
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
                  onHoverEnter={onSavedPassageHoverEnter}
                  onHoverLeave={onSavedPassageHoverLeave}
                  onToggleSavedPassage={onToggleSavedPassage}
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
            density={isReadMode ? "reading" : "default"}
            onCollapseVerse={handleCollapseVerse}
            highlights={highlights}
            onCreateHighlight={onCreateHighlight}
            onDeleteHighlight={onDeleteHighlight}
            onRecolorHighlight={onRecolorHighlight}
            forceAddButtonVisible={forceAddButtonVisible}
            book={currentChapter?.book}
            chapter={currentChapter?.chapter}
            addNoteTourId={addNoteTourId}
            rowTourId={rowTourId}
            passageHeart={passageHeart}
            isInHoveredSavedPassage={isInHoveredSavedPassage}
            handlers={{
              onAddNote,
              onMouseDown,
              onMouseEnter,
              onMouseLeave,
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
          {...(isAnyOpen ? { "data-notes-open": "" } : {})}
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
                viewMode={viewMode}
                isPill={showVerseAsPill}
                currentChapter={currentChapter}
                editingNoteIds={editingNoteIds}
                editDraftNoteIds={editDraftIds}
                savedEditOverrides={savedEditOverrides}
                onRetargetVerse={onRetargetEditNote}
                onSaveEdit={onSaveEdit}
                onCancelEdit={(noteId) => onCancelEditor(`edit:${noteId}`)}
                onEditorDirtyChange={(noteId, isDirty) =>
                  onEditorDirtyChange(`edit:${noteId}`, isDirty)
                }
                onEditorFocus={(noteId) => onEditorFocus(`edit:${noteId}`)}
                onOpen={() => onOpenVerseNotes(verseNumber)}
                onClose={() => onCloseVerseNotes(verseNumber)}
                onEdit={(noteId) => {
                  const note = visibleSingleNotes.find(
                    (n) => n.noteId === noteId,
                  );
                  if (note)
                    onEditNote(noteId, note.verseRef, verseNumber, false);
                }}
                onDelete={onDelete}
                onAddNote={() => onAddNote(verseNumber)}
                onLastNoteDeletedAfterExit={(noteId) =>
                  onNoteDeleteCleanup(noteId, verseNumber, false)
                }
                onExitingLastChange={setIsExitingSingleNote}
                onMouseEnter={() => onSingleBubbleMouseEnter(verseNumber)}
                onMouseLeave={onSingleBubbleMouseLeave}
              />
            </motion.div>
          ) : null}

          {passageNoteJsx}

          <AnimatePresence initial={false}>
            {draftsForThisAnchor.map((draft) => {
              const composerMotion = draftComposerMotionProps(
                retargetingEditorKey === draft.editorKey,
                reduceMotion,
              );
              const composerLayoutId = draftComposerLayoutId(draft.editorKey);
              return (
                <LayoutGroup
                  key={draft.editorKey}
                  id={draftDockLayoutGroupId(draft.editorKey)}
                  inherit={false}
                >
                  <motion.div
                    layout
                    layoutId={composerLayoutId}
                    data-draft-layout-id={composerLayoutId}
                    data-note-surface
                    initial={composerMotion.initial}
                    animate={composerMotion.animate}
                    exit={composerMotion.exit}
                    transition={composerMotion.transition}
                  >
                    <NoteEditor
                      verseRef={draft.verseRef}
                      initialContent={draft.snapshot?.body}
                      initialBody={draft.snapshot?.noteBody}
                      initialTags={draft.snapshot?.tags}
                      variant={
                        draft.verseRef.startVerse !== draft.verseRef.endVerse
                          ? "passage"
                          : "default"
                      }
                      autosaveKey={
                        draft.draftClientKey ??
                        newDraftClientKey(
                          draft.verseRef.book,
                          draft.verseRef.chapter,
                          draft.editorKey,
                        )
                      }
                      onSave={(body, tags) =>
                        onSaveNew(draft.verseRef, body, tags)
                      }
                      onCancel={() => onCancelEditor(draft.editorKey)}
                      onDirtyChange={(isDirty) =>
                        onEditorDirtyChange(draft.editorKey, isDirty)
                      }
                      onFocusWithin={() => onEditorFocus(draft.editorKey)}
                      autoFocus={draft.autoFocus ?? true}
                      onRetargetVerse={
                        onRetargetNewDraft
                          ? (nextRef, snapshot) =>
                              onRetargetNewDraft(
                                draft.editorKey,
                                nextRef,
                                snapshot,
                              )
                          : undefined
                      }
                    />
                  </motion.div>
                </LayoutGroup>
              );
            })}
            {dockedEditComposers.map((composer) => {
              const composerMotion = draftComposerMotionProps(
                retargetingEditorKey === composer.editorKey,
                reduceMotion,
              );
              const composerLayoutId = draftComposerLayoutId(
                composer.editorKey,
              );
              return (
                <LayoutGroup
                  key={composer.editorKey}
                  id={draftDockLayoutGroupId(composer.editorKey)}
                  inherit={false}
                >
                  <motion.div
                    layout
                    layoutId={composerLayoutId}
                    data-draft-layout-id={composerLayoutId}
                    data-note-surface
                    initial={composerMotion.initial}
                    animate={composerMotion.animate}
                    exit={composerMotion.exit}
                    transition={composerMotion.transition}
                  >
                    <NoteEditor
                      verseRef={composer.verseRef}
                      initialContent={composer.snapshot?.body}
                      initialBody={composer.snapshot?.noteBody}
                      initialTags={composer.snapshot?.tags}
                      variant={
                        composer.verseRef.startVerse !==
                        composer.verseRef.endVerse
                          ? "passage"
                          : "default"
                      }
                      dirtyAsNewDraft={false}
                      rangeDirty
                      currentChapter={currentChapter}
                      autosaveKey={editDraftClientKey(composer.noteId)}
                      draftNoteId={composer.noteId}
                      savedNote={composer.savedBaseline}
                      onSave={(body, tags) =>
                        onSaveEdit(composer.noteId, body, tags)
                      }
                      onCancel={() => onCancelEditor(composer.editorKey)}
                      onDirtyChange={(isDirty) =>
                        onEditorDirtyChange(composer.editorKey, isDirty)
                      }
                      onFocusWithin={() => onEditorFocus(composer.editorKey)}
                      onRetargetVerse={
                        onRetargetEditNote
                          ? (nextRef, snapshot) =>
                              onRetargetEditNote(
                                composer.noteId,
                                nextRef,
                                snapshot,
                              )
                          : undefined
                      }
                    />
                  </motion.div>
                </LayoutGroup>
              );
            })}
          </AnimatePresence>
        </motion.div>
      </div>
    </LayoutGroup>
  );
});
