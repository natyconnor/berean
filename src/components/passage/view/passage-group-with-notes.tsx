import {
  memo,
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useReducedMotion,
} from "framer-motion";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";
import { VerseTextPane } from "./verse-text-pane";
import { PassageNotesBubble } from "../passage-notes-bubble";
import { VerseNotesPill } from "../verse-notes";
import { NoteEditor } from "@/components/notes/note-editor";
import {
  editDraftClientKey,
  editDraftNoteIds,
  newDraftClientKey,
  type PersistableDraft,
} from "@/lib/note-draft";
import type { VerseInteractionHandlers } from "../verse-row";
import {
  SELECTION_BAR_PINNED_QUERY,
  SelectionMemorizeBar,
  type SelectionMemorizeBarProps,
} from "../selection-memorize-bar";
import {
  LAYOUT_CORRECTION_TRANSITION,
  CROSSFADE_TRANSITION,
  retargetLayoutTransition,
} from "../note-animation-config";
import { passageColumnsClass } from "../passage-columns";
import type { Id } from "../../../../convex/_generated/dataModel";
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
  groupUsesRetargetMotion,
} from "../draft-retarget-presence";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type {
  HighlightRange,
  VerseHeadingAtOffset,
} from "@/lib/highlight-utils";
import type { CurrentChapter } from "./verse-row-with-notes";
import { PassageRailGutter, type PassageRailMark } from "../passage-heart-rail";

/** What the selection bar shows and does for this group's range. */
export type GroupSelectionBar = Omit<
  SelectionMemorizeBarProps,
  "pinned" | "className"
>;

interface PassageGroupWithNotesProps {
  verses: Array<{
    verseNumber: number;
    text: string;
    midHeadings?: VerseHeadingAtOffset[];
  }>;
  passageNotes: NoteWithRef[];
  singleNotesByVerse: Map<number, NoteWithRef[]>;
  viewMode: "compose" | "read";
  currentChapter: CurrentChapter;
  highlightsByVerse: Map<number, HighlightRange[]>;
  onCreateHighlight?: (
    verse: number,
    startOffset: number,
    endOffset: number,
    color: string,
  ) => void;
  onDeleteHighlight?: (highlightId: string) => void;
  onRecolorHighlight?: (highlightId: string, color: string) => void;
  isPassageOpen: boolean;
  editingNoteIds: Set<Id<"notes">>;
  draftsForAnchor: NewDraftAtAnchor[];
  editComposersForAnchor?: EditComposerAtAnchor[];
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
  inPlaceRetargetActive?: boolean;
  savedEditOverrides?: Map<Id<"notes">, SavedEditOverride>;
  focusDistance?: number | null;
  onOpenPassageNotes: (verseNumber: number) => void;
  onClosePassageNotes: (verseNumber: number) => void;
  onOpenVerseNotes: (verseNumber: number) => void;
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
  onPassageBubbleMouseEnter: (verseNumber: number) => void;
  onPassageBubbleMouseLeave: () => void;
  onCollapse: () => void;
  /**
   * Selection bar for a selected range of 2+ verses; `null` hides it (not
   * selected, Focus mode, a tour). It also hides while a highlight toolbar is open.
   */
  selectionBar?: GroupSelectionBar | null;
  hoveredSavedPassage?: { startVerse: number; endVerse: number } | null;
  /** Memorized-passage heart and rail marks for verses in this group. */
  passageRailByVerse?: ReadonlyMap<number, PassageRailMark>;
  chapterDrafts?: PersistableDraft[];
}

const NOOP_HANDLERS: VerseInteractionHandlers = {
  onAddNote: () => {},
  onMouseDown: () => {},
  onMouseEnter: () => {},
  onMouseLeave: () => {},
};

const EMPTY_NOTE_INDICATOR = {
  hasOwnNote: false,
  isPassageAnchor: false,
  isInPassageRange: false,
} as const;

const EMPTY_SELECTION = {
  isSelected: false,
  isInSelectionRange: false,
  isPassageSelection: false,
} as const;

const EMPTY_HOVER = {
  isPassageRangeActive: false,
  isNoteBubbleHovered: false,
} as const;

export const PassageGroupWithNotes = memo(function PassageGroupWithNotes({
  verses,
  passageNotes,
  singleNotesByVerse,
  viewMode,
  currentChapter,
  highlightsByVerse,
  onCreateHighlight,
  onDeleteHighlight,
  onRecolorHighlight,
  isPassageOpen,
  editingNoteIds,
  draftsForAnchor,
  editComposersForAnchor = [],
  focusDistance = null,
  onOpenPassageNotes,
  onClosePassageNotes,
  onOpenVerseNotes,
  onEditNote,
  onDelete,
  onSaveEdit,
  onSaveNew,
  onCancelEditor,
  onEditorDirtyChange,
  onEditorFocus,
  onStartCreatingPassageNote,
  onNoteDeleteCleanup,
  onPassageBubbleMouseEnter,
  onPassageBubbleMouseLeave,
  onCollapse,
  selectionBar = null,
  hoveredSavedPassage = null,
  passageRailByVerse,
  onRetargetNewDraft,
  onRetargetEditNote,
  retargetingEditorKey = null,
  inPlaceRetargetActive = false,
  savedEditOverrides,
  chapterDrafts,
}: PassageGroupWithNotesProps) {
  const reduceMotion = useReducedMotion() === true;
  const editDraftIds = useMemo(
    () => editDraftNoteIds(chapterDrafts ?? []),
    [chapterDrafts],
  );
  const ownsRetarget = groupUsesRetargetMotion(
    [...draftsForAnchor, ...editComposersForAnchor],
    retargetingEditorKey,
    inPlaceRetargetActive,
  );
  const dockedEditorKey =
    draftsForAnchor[0]?.editorKey ?? editComposersForAnchor[0]?.editorKey;
  const dockedEditComposers = editComposersForAnchor.filter(
    (composer) => !passageNotes.some((note) => note.noteId === composer.noteId),
  );
  const [isExitingPassageNote, setIsExitingPassageNote] = useState(false);
  const anchorVerse = verses[0]?.verseNumber ?? 0;
  const barPinned = useMediaQuery(SELECTION_BAR_PINNED_QUERY);
  const [highlightToolbarVerses, setHighlightToolbarVerses] = useState<
    ReadonlySet<number>
  >(() => new Set());
  const handleHighlightToolbarChange = useCallback(
    (verseNumber: number, open: boolean) => {
      setHighlightToolbarVerses((prev) => {
        if (prev.has(verseNumber) === open) return prev;
        const next = new Set(prev);
        if (open) next.add(verseNumber);
        else next.delete(verseNumber);
        return next;
      });
    },
    [],
  );
  const hasSelectionBar = selectionBar !== null && verses.length >= 2;
  const showSelectionBar = hasSelectionBar && highlightToolbarVerses.size === 0;
  const selectionBarElement =
    showSelectionBar && selectionBar ? (
      <SelectionMemorizeBar
        {...selectionBar}
        pinned={barPinned}
        className={
          barPinned
            ? "mx-2 mt-1 mb-2 w-auto"
            : "absolute -top-4 left-[50px] z-30"
        }
      />
    ) : null;

  const handleCollapseGroup = useCallback(() => {
    for (const composer of dockedEditComposers) {
      onCancelEditor(composer.editorKey);
    }
    onCollapse();
  }, [dockedEditComposers, onCancelEditor, onCollapse]);

  const handleVerseNotePillClick = useCallback(
    (verseNumber: number) => {
      onClosePassageNotes(anchorVerse);
      onOpenVerseNotes(verseNumber);
    },
    [anchorVerse, onClosePassageNotes, onOpenVerseNotes],
  );

  const visibleSingleNotesByVerse = useMemo(() => {
    if (editingNoteIds.size === 0) return singleNotesByVerse;
    const next = new Map<number, NoteWithRef[]>();
    for (const [verse, notes] of singleNotesByVerse) {
      const visible = notes.filter((note) => !editingNoteIds.has(note.noteId));
      if (visible.length > 0) next.set(verse, visible);
    }
    return next;
  }, [editingNoteIds, singleNotesByVerse]);

  const versesWithSingleNotes = useMemo(
    () =>
      verses.filter((v) => {
        const notes = visibleSingleNotesByVerse.get(v.verseNumber);
        return notes !== undefined && notes.length > 0;
      }),
    [verses, visibleSingleNotesByVerse],
  );

  const isReadMode = viewMode === "read";

  const focusDimStyle: CSSProperties | undefined = useMemo(() => {
    if (focusDistance === null) return undefined;
    if (focusDistance === 0) return { opacity: 1, filter: "none" };
    if (focusDistance === 1) return { opacity: 0.55, filter: "blur(0.4px)" };
    if (focusDistance === 2) return { opacity: 0.3, filter: "blur(0.8px)" };
    return { opacity: 0.12, filter: "blur(1.2px)" };
  }, [focusDistance]);

  const isFocusDimmed = focusDistance !== null && focusDistance > 0;

  return (
    <LayoutGroup id={`passage-group-${anchorVerse}`}>
      <div
        data-retarget-owner={ownsRetarget ? "true" : "false"}
        className={cn(
          "grid items-start",
          passageColumnsClass(isReadMode),
          "transition-[margin,opacity,filter] duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] my-3",
          isFocusDimmed && "pointer-events-none",
        )}
        style={focusDimStyle}
        data-note-surface
      >
        {/* LEFT — stacked expanded verse rows in a shared passage shell */}
        <motion.div
          layout="position"
          transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
          className="flex h-full min-h-0 min-w-0 flex-col self-stretch"
        >
          <motion.div
            initial={ownsRetarget ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: ownsRetarget && reduceMotion ? 1 : 0 }}
            transition={
              ownsRetarget
                ? retargetLayoutTransition(reduceMotion)
                : CROSSFADE_TRANSITION
            }
            className={cn(
              "relative flex h-full min-h-0 flex-col justify-center rounded-lg bg-amber-100/60 dark:bg-[var(--cl-passage-surface-soft)] cl-depth-2 cl-transition",
              hasSelectionBar && !barPinned && "pt-2",
            )}
          >
            {barPinned ? null : selectionBarElement}
            <div className="flex">
              <div className="flex flex-1 flex-col">
                {verses.map((verse, index) => {
                  const railMark = passageRailByVerse?.get(verse.verseNumber);
                  return (
                    <motion.div
                      key={verse.verseNumber}
                      className="relative"
                      layout={ownsRetarget}
                      layoutId={
                        ownsRetarget && dockedEditorKey
                          ? `draft-verse-${dockedEditorKey}-${verse.verseNumber}`
                          : undefined
                      }
                    >
                      {railMark ? <PassageRailGutter mark={railMark} /> : null}
                      <VerseTextPane
                        verseNumber={verse.verseNumber}
                        text={verse.text}
                        midHeadings={verse.midHeadings}
                        selection={EMPTY_SELECTION}
                        noteIndicator={EMPTY_NOTE_INDICATOR}
                        hover={EMPTY_HOVER}
                        isExpanded={true}
                        variant="groupedPassage"
                        showCollapseControl={index === 0}
                        book={currentChapter.book}
                        chapter={currentChapter.chapter}
                        onCollapseVerse={handleCollapseGroup}
                        highlights={highlightsByVerse.get(verse.verseNumber)}
                        onCreateHighlight={onCreateHighlight}
                        onDeleteHighlight={onDeleteHighlight}
                        onRecolorHighlight={onRecolorHighlight}
                        isInHoveredSavedPassage={
                          hoveredSavedPassage !== null &&
                          verse.verseNumber >= hoveredSavedPassage.startVerse &&
                          verse.verseNumber <= hoveredSavedPassage.endVerse
                        }
                        handlers={NOOP_HANDLERS}
                        onHighlightToolbarChange={handleHighlightToolbarChange}
                      />
                    </motion.div>
                  );
                })}
              </div>
            </div>
            {barPinned ? selectionBarElement : null}
          </motion.div>
        </motion.div>

        {/* RIGHT — shared notes column */}
        <motion.div
          layout="position"
          transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
          className="min-w-0 py-1 select-none"
          data-note-surface
        >
          <div className="flex items-start gap-3">
            {versesWithSingleNotes.length > 0 && (
              <div className="shrink-0 flex flex-col items-start gap-1.5 pt-0.5">
                {versesWithSingleNotes.map((verse) => {
                  const notes = visibleSingleNotesByVerse.get(
                    verse.verseNumber,
                  )!;
                  return (
                    <div
                      key={verse.verseNumber}
                      className="flex flex-col items-center gap-0.5"
                    >
                      <span className="text-[9px] font-semibold text-muted-foreground tabular-nums leading-none">
                        v{verse.verseNumber}
                      </span>
                      <VerseNotesPill
                        count={notes.length}
                        onClick={() =>
                          handleVerseNotePillClick(verse.verseNumber)
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-1.5">
              {(passageNotes.length > 0 || isExitingPassageNote) && (
                <motion.div
                  layout="position"
                  transition={{ layout: LAYOUT_CORRECTION_TRANSITION }}
                >
                  <PassageNotesBubble
                    notes={passageNotes}
                    isOpen={isPassageOpen}
                    isGlowing={false}
                    viewMode={viewMode}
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
                    onOpen={() => onOpenPassageNotes(anchorVerse)}
                    onClose={() => onClosePassageNotes(anchorVerse)}
                    onEdit={(noteId: Id<"notes">) => {
                      const note = passageNotes.find(
                        (n) => n.noteId === noteId,
                      );
                      if (note)
                        onEditNote(noteId, note.verseRef, anchorVerse, true);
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
                      onNoteDeleteCleanup(noteId, anchorVerse, true)
                    }
                    onExitingLastChange={setIsExitingPassageNote}
                    onMouseEnter={() => onPassageBubbleMouseEnter(anchorVerse)}
                    onMouseLeave={onPassageBubbleMouseLeave}
                  />
                </motion.div>
              )}

              <AnimatePresence initial={false}>
                {draftsForAnchor.map((draft) => {
                  const composerMotion = draftComposerMotionProps(
                    retargetingEditorKey === draft.editorKey,
                    reduceMotion,
                  );
                  const composerLayoutId = draftComposerLayoutId(
                    draft.editorKey,
                  );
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
                            draft.verseRef.startVerse !==
                            draft.verseRef.endVerse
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
                          onFocusWithin={() =>
                            onEditorFocus(composer.editorKey)
                          }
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
            </div>
          </div>
        </motion.div>
      </div>
    </LayoutGroup>
  );
});
