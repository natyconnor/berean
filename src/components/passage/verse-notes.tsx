import { memo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Pencil, Plus, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import type { SavedEditOverride } from "./hooks/use-passage-notes-ui-state";
import {
  NoteCardActions,
  NoteTagList,
  StackedCardBackground,
  HoverEditButton,
  NoteContent,
} from "@/components/notes/view/note-card-primitives";
import { cn } from "@/lib/utils";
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
  viewMode?: "compose" | "read";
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
    snapshot: { body: string; tags: string[] },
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
}

export const VerseNotes = memo(function VerseNotes({
  notes,
  isOpen,
  viewMode = "compose",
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

  const isReadMode = viewMode === "read";
  const supportsInlineEditing = !!onSaveEdit && !!onCancelEdit;
  const hasEditsInGroup =
    supportsInlineEditing && editingNoteIds
      ? notes.some((note) => editingNoteIds.has(note.noteId))
      : false;
  const isEditingWithinGroup = hasEditsInGroup;
  const shouldShowExpanded = isOpen || isReadMode || isEditingWithinGroup;

  const bubbleState: BubbleState = isExitingLast
    ? "expanded"
    : isPill && !isEditingWithinGroup
      ? "pill"
      : shouldShowExpanded || isReadMode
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
          className={isReadMode ? "space-y-3" : "min-h-[96px] space-y-1.5"}
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          {!isReadMode && visibleNotes.length > 0 && (
            <div className="flex items-center justify-between">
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
                    density={isReadMode ? "reading" : "default"}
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
}: {
  count: number;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          data-note-trigger
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full border bg-card hover:bg-muted/50 transition-colors cursor-pointer text-xs text-muted-foreground"
          onClick={onClick}
        >
          <Pencil className="h-3 w-3" />
          <span>{count}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {count} verse {count === 1 ? "note" : "notes"}
      </TooltipContent>
    </Tooltip>
  );
}

function ExpandedBubble({
  note,
  currentChapter,
  density = "default",
  hasEditDraft = false,
  onEdit,
  onDelete,
}: {
  note: VerseNote;
  currentChapter?: { book: string; chapter: number };
  density?: "default" | "reading";
  hasEditDraft?: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const isReading = density === "reading";

  return (
    <div
      className={cn(
        isReading ? "rounded-xl px-4 py-3" : "rounded-lg px-3 py-2.5 text-sm",
        "bg-card shadow-none cl-depth-3 cl-transition",
        isReading && "group",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <NoteContent
          content={note.content}
          body={note.body}
          density={density}
          currentChapter={currentChapter}
          className={
            isReading ? "min-w-0 flex-1 text-foreground" : "min-w-0 flex-1"
          }
        />
        <NoteCardActions
          onEdit={onEdit}
          onDelete={onDelete}
          hasEditDraft={hasEditDraft}
          reveal={hasEditDraft || !isReading ? "always" : "hover"}
        />
      </div>
      <NoteTagList
        tags={note.tags}
        size={isReading ? "sm" : "xs"}
        className="mt-2"
      />
    </div>
  );
}
