import { memo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Pencil, Plus, ChevronUp, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { NoteEditor } from "@/components/notes/note-editor";
import { editDraftClientKey } from "@/lib/note-draft";
import type { Id } from "../../../convex/_generated/dataModel";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { NewDraftSnapshot } from "./hooks/passage-note-editors";
import type { SavedEditOverride } from "./hooks/use-passage-notes-ui-state";
import {
  NoteCardActions,
  NoteTagList,
  StackedCardBackground,
  HoverEditButton,
  NoteContent,
} from "@/components/notes/view/note-card-primitives";
import { NoteBubbleShell, type BubbleState } from "./view/note-bubble-shell";
import {
  LAYOUT_CORRECTION_TRANSITION,
  NOTE_DELETE_EXIT,
  NOTE_DELETE_REDUCED_EXIT,
  NOTE_SHAKE_KEYFRAMES,
} from "./note-animation-config";
import { useOptimisticNoteRemoval } from "./hooks/use-optimistic-note-removal";

export type VerseNote = NoteWithRef;

interface CurrentChapter {
  book: string;
  chapter: number;
}

interface VerseNotesProps {
  notes: VerseNote[];
  isOpen: boolean;
  isPill?: boolean;
  currentChapter?: CurrentChapter;
  editingNoteIds?: Set<Id<"notes">>;
  onSaveEdit?: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => void | Promise<void>;
  onCancelEdit?: (noteId: Id<"notes">) => void;
  onEditorDirtyChange?: (noteId: Id<"notes">, isDirty: boolean) => void;
  onEditorFocus?: (noteId: Id<"notes">) => void;
  onRetargetVerse?: (
    noteId: Id<"notes">,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  savedEditOverrides?: Map<Id<"notes">, SavedEditOverride>;
  onOpen: () => void;
  onClose: () => void;
  onEdit: (noteId: Id<"notes">) => void;
  onDelete: (noteId: Id<"notes">) => Promise<void>;
  onAddNote: () => void;
  onLastNoteDeletedAfterExit?: (noteId: Id<"notes">) => void;
  onExitingLastChange?: (isExiting: boolean) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  /** Saved notes in this group that currently have an edit draft. */
  editDraftNoteIds?: ReadonlySet<string>;
  /**
   * The verse, when its notes are open beside a passage's. They get their own
   * card with the verse named, and a close button that isn't the passage's
   * Collapse.
   */
  besidePassageVerse?: number;
}

export const VerseNotes = memo(function VerseNotes({
  notes,
  isOpen,
  isPill = false,
  currentChapter,
  editingNoteIds,
  onSaveEdit,
  onCancelEdit,
  onEditorDirtyChange,
  onEditorFocus,
  onRetargetVerse,
  savedEditOverrides,
  onOpen,
  onClose,
  onEdit,
  onDelete,
  onAddNote,
  onLastNoteDeletedAfterExit,
  onExitingLastChange,
  onMouseEnter,
  onMouseLeave,
  editDraftNoteIds,
  besidePassageVerse,
}: VerseNotesProps) {
  const reduceMotion = useReducedMotion();
  const {
    visibleNotes,
    isExitingLast,
    requestRemove,
    handleExitComplete,
    failedNoteId,
    clearFailed,
  } = useOptimisticNoteRemoval({
    notes,
    onDelete,
    onLastNoteDeletedAfterExit,
    onExitingLastChange,
  });

  if (notes.length === 0 && !isExitingLast) return null;

  const supportsInlineEditing = !!onSaveEdit && !!onCancelEdit;
  const hasEditsInGroup =
    supportsInlineEditing && editingNoteIds
      ? notes.some((note) => editingNoteIds.has(note.noteId))
      : false;
  const isEditingWithinGroup = hasEditsInGroup;
  const shouldShowExpanded = isOpen || isEditingWithinGroup;

  const bubbleState: BubbleState = isExitingLast
    ? "expanded"
    : isPill && !isEditingWithinGroup
      ? "pill"
      : shouldShowExpanded
        ? "expanded"
        : "collapsed";

  const exitVariant = reduceMotion
    ? NOTE_DELETE_REDUCED_EXIT
    : NOTE_DELETE_EXIT;

  return (
    <NoteBubbleShell
      state={bubbleState}
      pill={<VerseNotesPill count={notes.length} onClick={onOpen} />}
      collapsed={
        notes.length === 1 ? (
          <CollapsedBubble
            note={notes[0]}
            currentChapter={currentChapter}
            onClick={onOpen}
            onEdit={() => onEdit(notes[0].noteId)}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
          />
        ) : notes.length > 1 ? (
          <StackedBubble
            count={notes.length}
            preview={notes[0].content}
            onClick={onOpen}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
          />
        ) : null
      }
      expanded={
        <div
          data-note-surface
          className={cn(
            "space-y-1.5",
            besidePassageVerse === undefined
              ? "min-h-[96px]"
              : "rounded-lg border bg-card/60 p-2.5",
          )}
          role={besidePassageVerse === undefined ? undefined : "group"}
          aria-label={
            besidePassageVerse === undefined
              ? undefined
              : `Notes on verse ${besidePassageVerse}`
          }
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          {visibleNotes.length > 0 && (
            <div
              className={cn(
                "flex items-center",
                besidePassageVerse === undefined
                  ? "justify-between"
                  : "gap-2 pl-1",
              )}
            >
              {besidePassageVerse !== undefined && (
                <div className="mr-auto flex min-w-0 items-center gap-1.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  <Pencil className="h-3 w-3 shrink-0" />
                  Verse {besidePassageVerse}
                </div>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="flex items-center gap-1 text-xs font-medium transition-colors text-primary hover:text-primary/80"
                    onClick={onAddNote}
                  >
                    <Plus className="h-3 w-3" />
                    New note
                  </button>
                </TooltipTrigger>
                <TooltipContent>Add new note for this verse</TooltipContent>
              </Tooltip>
              {besidePassageVerse === undefined ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      onClick={onClose}
                    >
                      <ChevronUp className="h-3 w-3" />
                      Collapse
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Collapse notes</TooltipContent>
                </Tooltip>
              ) : (
                <button
                  type="button"
                  className="-my-1.5 flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  onClick={onClose}
                  aria-label={`Close verse ${besidePassageVerse} notes`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <AnimatePresence mode="popLayout" onExitComplete={handleExitComplete}>
            {visibleNotes.map((note, index) => (
              <motion.div
                key={note.noteId}
                layout
                exit={exitVariant}
                transition={{
                  layout: LAYOUT_CORRECTION_TRANSITION,
                  delay: index * 0.03,
                }}
                animate={
                  note.noteId === failedNoteId
                    ? { x: NOTE_SHAKE_KEYFRAMES }
                    : undefined
                }
                onAnimationComplete={() => {
                  if (note.noteId === failedNoteId) clearFailed();
                }}
              >
                {supportsInlineEditing && editingNoteIds?.has(note.noteId) ? (
                  <div data-note-surface>
                    <NoteEditor
                      verseRef={
                        savedEditOverrides?.get(note.noteId)?.verseRef ??
                        note.verseRef
                      }
                      initialContent={
                        savedEditOverrides?.get(note.noteId)?.snapshot?.body ??
                        note.content
                      }
                      initialBody={
                        savedEditOverrides?.get(note.noteId)?.snapshot
                          ?.noteBody ??
                        (savedEditOverrides?.get(note.noteId)?.snapshot
                          ? undefined
                          : note.body)
                      }
                      initialTags={
                        savedEditOverrides?.get(note.noteId)?.snapshot?.tags ??
                        note.tags
                      }
                      currentChapter={currentChapter}
                      dirtyAsNewDraft={false}
                      rangeDirty={
                        savedEditOverrides?.get(note.noteId)?.rangeDirty ??
                        false
                      }
                      autosaveKey={editDraftClientKey(note.noteId)}
                      draftNoteId={note.noteId}
                      savedNote={
                        savedEditOverrides?.get(note.noteId)?.savedBaseline ?? {
                          content: note.content,
                          body: note.body,
                          tags: note.tags,
                          verseRef: note.verseRef,
                        }
                      }
                      onSave={(body, tags) =>
                        onSaveEdit(note.noteId, body, tags)
                      }
                      onCancel={() => onCancelEdit(note.noteId)}
                      onDirtyChange={
                        onEditorDirtyChange
                          ? (isDirty) =>
                              onEditorDirtyChange(note.noteId, isDirty)
                          : undefined
                      }
                      onFocusWithin={
                        onEditorFocus
                          ? () => onEditorFocus(note.noteId)
                          : undefined
                      }
                      onRetargetVerse={
                        onRetargetVerse
                          ? (nextRef, snapshot) =>
                              onRetargetVerse(note.noteId, nextRef, snapshot)
                          : undefined
                      }
                    />
                  </div>
                ) : (
                  <ExpandedBubble
                    note={note}
                    currentChapter={currentChapter}
                    hasEditDraft={editDraftNoteIds?.has(note.noteId) === true}
                    onEdit={() => onEdit(note.noteId)}
                    onDelete={() => requestRemove(note.noteId)}
                  />
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      }
    />
  );
});

function CollapsedBubble({
  note,
  currentChapter,
  onClick,
  onEdit,
  onMouseEnter,
  onMouseLeave,
}: {
  note: VerseNote;
  currentChapter?: { book: string; chapter: number };
  onClick: () => void;
  onEdit: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  return (
    <div
      className="group relative"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <button
        type="button"
        data-note-trigger
        className="flex min-h-10 w-full cursor-pointer flex-col justify-center gap-1 py-2 pl-3 pr-12 text-left transition-colors rounded-lg text-[13px] bg-card cl-depth-1 cl-transition shadow-none"
        onClick={onClick}
      >
        <NoteContent
          content={note.content}
          body={note.body}
          truncateAt={100}
          currentChapter={currentChapter}
          className="text-muted-foreground line-clamp-2"
        />
        <NoteTagList tags={note.tags} />
      </button>
      <HoverEditButton onEdit={onEdit} />
    </div>
  );
}

function StackedBubble({
  count,
  preview,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: {
  count: number;
  preview: string;
  onClick: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  return (
    <button
      type="button"
      data-note-trigger
      className="relative block w-full cursor-pointer text-left"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <StackedCardBackground count={count} variant="muted" isCandlelight />
      <div className="relative px-2.5 py-1.5 text-xs transition-colors rounded-lg bg-card cl-depth-1 cl-transition shadow-none">
        <div className="flex items-center justify-between mb-0.5">
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
            {count} notes
          </Badge>
        </div>
        <p className="text-muted-foreground line-clamp-1 text-xs">{preview}</p>
      </div>
    </button>
  );
}

export function VerseNotesPill({
  count,
  onClick,
  toggle,
}: {
  count: number;
  onClick: () => void;
  /** Set when the pill shows and hides its notes next to an open passage. */
  toggle?: { verseNumber: number; isOpen: boolean };
}) {
  const noun = count === 1 ? "note" : "notes";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-note-trigger
          aria-label={
            toggle ? `Verse ${toggle.verseNumber} ${noun}` : undefined
          }
          aria-pressed={toggle?.isOpen}
          className={cn(
            "inline-flex items-center gap-1 px-2 py-1 rounded-full border transition-colors cursor-pointer text-xs",
            toggle?.isOpen
              ? "border-primary bg-primary text-primary-foreground hover:bg-primary/85"
              : "bg-card text-muted-foreground hover:bg-muted/50",
          )}
          onClick={onClick}
        >
          <Pencil className="h-3 w-3" />
          <span>{count}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {toggle
          ? `${toggle.isOpen ? "Hide" : "Show"} verse ${toggle.verseNumber} ${noun}`
          : `${count} verse ${noun}`}
      </TooltipContent>
    </Tooltip>
  );
}

function ExpandedBubble({
  note,
  currentChapter,
  hasEditDraft = false,
  onEdit,
  onDelete,
}: {
  note: VerseNote;
  currentChapter?: { book: string; chapter: number };
  hasEditDraft?: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="rounded-lg px-3 py-2.5 text-sm bg-card shadow-none cl-depth-3 cl-transition">
      <div className="flex items-start justify-between gap-2">
        <NoteContent
          content={note.content}
          body={note.body}
          currentChapter={currentChapter}
          className="min-w-0 flex-1"
        />
        <NoteCardActions
          onEdit={onEdit}
          onDelete={onDelete}
          hasEditDraft={hasEditDraft}
        />
      </div>
      <NoteTagList tags={note.tags} size="xs" className="mt-2" />
    </div>
  );
}
