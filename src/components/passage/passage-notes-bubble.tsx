import { memo } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Plus, ChevronUp, BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  formatVerseRange,
  formatVerseRef,
  unionVerseRefs,
  verseRefsHaveMixedRanges,
  type VerseRef,
} from "@/lib/verse-ref-utils";
import type { Id } from "../../../convex/_generated/dataModel";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { NoteBody } from "@/lib/note-inline-content";
import type { SavedEditOverride } from "./hooks/use-passage-notes-ui-state";
import {
  HoverEditButton,
  NoteCardActions,
  NoteContent,
  NoteTagList,
} from "@/components/notes/view/note-card-primitives";
import { NoteEditor } from "@/components/notes/note-editor";
import { editDraftClientKey } from "@/lib/note-draft";
import { NoteBubbleShell, type BubbleState } from "./view/note-bubble-shell";
import {
  LAYOUT_CORRECTION_TRANSITION,
  NOTE_DELETE_EXIT,
  NOTE_DELETE_REDUCED_EXIT,
  NOTE_SHAKE_KEYFRAMES,
} from "./note-animation-config";
import { useOptimisticNoteRemoval } from "./hooks/use-optimistic-note-removal";

type PassageNote = NoteWithRef;

interface CurrentChapter {
  book: string;
  chapter: number;
}

interface PassageNotesBubbleProps {
  notes: PassageNote[];
  isOpen: boolean;
  isGlowing: boolean;
  viewMode?: "compose" | "read";
  isPill?: boolean;
  compact?: boolean;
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

export const PassageNotesBubble = memo(function PassageNotesBubble({
  notes,
  isOpen,
  isGlowing,
  viewMode = "compose",
  isPill = false,
  compact = false,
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
}: PassageNotesBubbleProps) {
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

  const noteRefs = notes.map((note) => note.verseRef);
  const groupVerseRef = unionVerseRefs(noteRefs);
  const groupVerseRefLabel = groupVerseRef ? formatVerseRef(groupVerseRef) : "";
  const showPerNoteRanges = verseRefsHaveMixedRanges(noteRefs);

  const isReadMode = viewMode === "read";
  const supportsInlineEditing = !!onSaveEdit && !!onCancelEdit;
  const hasEditsInGroup =
    supportsInlineEditing && editingNoteIds
      ? notes.some((note) => editingNoteIds.has(note.noteId))
      : false;
  const isEditingWithinGroup = hasEditsInGroup;
  const shouldShowExpanded = isOpen || isReadMode || isEditingWithinGroup;

  const previewLength = compact ? 34 : 100;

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
      pill={
        notes.length > 0 ? (
          <PassageNotesPill
            count={notes.length}
            verseRefLabel={groupVerseRefLabel}
            onClick={onOpen}
            isGlowing={isGlowing}
          />
        ) : null
      }
      collapsed={
        notes.length > 0 ? (
          <CollapsedPassageBubble
            notes={notes}
            verseRefLabel={groupVerseRefLabel}
            previewLength={previewLength}
            currentChapter={currentChapter}
            compact={compact}
            isGlowing={isGlowing}
            onOpen={onOpen}
            onEdit={onEdit}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
          />
        ) : null
      }
      expanded={
        <div
          data-note-surface
          className={
            isReadMode
              ? "space-y-3 rounded-xl bg-amber-50/25 dark:bg-[var(--cl-passage-surface-soft)] p-3"
              : "min-h-[96px] space-y-1.5 rounded-lg bg-amber-50/30 dark:bg-[var(--cl-passage-surface-soft)] p-2.5"
          }
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
        >
          {visibleNotes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <BookOpen className="h-3 w-3 text-amber-600 dark:text-[var(--cl-passage-ink)] shrink-0" />
                <span className="min-w-0 truncate text-[10px] font-semibold text-amber-700 dark:text-[var(--cl-passage-ink)] uppercase tracking-wide">
                  {groupVerseRefLabel}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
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
                  <TooltipContent>Add new note for this passage</TooltipContent>
                </Tooltip>
                {!isReadMode && (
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
                )}
              </div>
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
                      variant="passage"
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
                  <ExpandedPassageNote
                    note={note}
                    showRangeLabel={showPerNoteRanges}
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

function CollapsedPassageBubble({
  notes,
  verseRefLabel,
  previewLength,
  currentChapter,
  compact,
  isGlowing,
  onOpen,
  onEdit,
  onMouseEnter,
  onMouseLeave,
}: {
  notes: PassageNote[];
  verseRefLabel: string;
  previewLength: number;
  currentChapter?: CurrentChapter;
  compact: boolean;
  isGlowing: boolean;
  onOpen: () => void;
  onEdit: (noteId: Id<"notes">) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  return (
    <div
      className={cn(
        "group relative text-sm transition-colors rounded-lg",
        "bg-amber-50/90 dark:bg-[var(--cl-passage-surface)]",
        "cl-depth-1 cl-transition shadow-none",
        "hover:bg-amber-50 dark:hover:bg-[var(--cl-passage-surface-hover)]",
        isGlowing && "cl-glow-pulse",
      )}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <button
        type="button"
        data-note-trigger
        className="w-full rounded-[inherit] text-left"
        onClick={onOpen}
      >
        <div
          className={cn(
            "px-3 py-2",
            compact && "px-2 py-1.5",
            notes.length === 1 && !compact && "pr-12",
          )}
        >
          <div className="mb-1 flex min-w-0 items-center gap-1.5">
            <BookOpen
              className={cn(
                "text-amber-600 dark:text-[var(--cl-passage-ink)] shrink-0",
                compact ? "h-2.5 w-2.5" : "h-3 w-3",
              )}
            />
            <span
              className={cn(
                "min-w-0 flex-1 font-semibold text-amber-700 dark:text-[var(--cl-passage-ink)] uppercase tracking-wide truncate",
                compact ? "text-[8px]" : "text-[10px]",
              )}
            >
              {verseRefLabel}
            </span>
            {notes.length > 1 && (
              <Badge
                variant="outline"
                className={cn(
                  "border-amber-300 text-amber-700 dark:border-[var(--cl-passage-line)] dark:text-[var(--cl-passage-ink)] ml-auto shrink-0",
                  compact ? "text-[8px] px-1 py-0" : "text-[10px] px-1.5 py-0",
                )}
              >
                {notes.length}
              </Badge>
            )}
          </div>
          <NoteContent
            content={notes[0].content}
            body={notes[0].body}
            truncateAt={previewLength}
            currentChapter={currentChapter}
            className={cn(
              "text-muted-foreground",
              compact ? "line-clamp-1 text-[10px]" : "line-clamp-2",
            )}
          />
          {!compact && notes[0].tags.length > 0 && (
            <NoteTagList
              tags={notes[0].tags}
              variant="passage"
              size="xs"
              className="mt-1.5"
            />
          )}
        </div>
      </button>
      {notes.length === 1 && !compact && (
        <HoverEditButton
          variant="passage"
          onEdit={() => onEdit(notes[0].noteId)}
        />
      )}
    </div>
  );
}

function PassageNotesPill({
  count,
  verseRefLabel,
  onClick,
  isGlowing,
}: {
  count: number;
  verseRefLabel: string;
  onClick: () => void;
  isGlowing: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          data-note-trigger
          className={cn(
            "inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800 transition-colors hover:bg-amber-100 dark:border-[var(--cl-passage-line)] dark:bg-[var(--cl-passage-surface)] dark:text-[var(--cl-passage-ink)] dark:hover:bg-[var(--cl-passage-surface-hover)]",
            isGlowing &&
              "ring-1 ring-amber-400/50 dark:ring-[var(--cl-passage-ink-dim)]",
          )}
          onClick={onClick}
        >
          <BookOpen className="h-3 w-3" />
          <span>{count}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {count} passage {count === 1 ? "note" : "notes"} for {verseRefLabel}
      </TooltipContent>
    </Tooltip>
  );
}

function ExpandedPassageNote({
  note,
  showRangeLabel,
  currentChapter,
  density = "default",
  hasEditDraft = false,
  onEdit,
  onDelete,
}: {
  note: PassageNote;
  showRangeLabel: boolean;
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
        isReading
          ? "rounded-lg bg-amber-50/90 dark:bg-[var(--cl-passage-surface)] px-4 py-3"
          : "rounded-md bg-amber-50/90 dark:bg-[var(--cl-passage-surface)] px-3 py-2 text-sm",
        "cl-depth-3-passage cl-transition shadow-none",
        isReading && "group",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          {showRangeLabel && (
            <div
              className={cn(
                "font-semibold text-amber-700 dark:text-[var(--cl-passage-ink)] uppercase tracking-wide",
                isReading ? "mb-1.5 text-[11px]" : "mb-1 text-[10px]",
              )}
            >
              {formatVerseRange(note.verseRef)}
            </div>
          )}
          <NoteContent
            content={note.content}
            body={note.body}
            density={density}
            currentChapter={currentChapter}
            className={isReading ? "text-foreground" : undefined}
          />
        </div>
        <NoteCardActions
          onEdit={onEdit}
          onDelete={onDelete}
          variant="passage"
          hasEditDraft={hasEditDraft}
          reveal={hasEditDraft || !isReading ? "always" : "hover"}
        />
      </div>
      <NoteTagList
        tags={note.tags}
        variant="passage"
        size={isReading ? "sm" : "xs"}
        className="mt-2"
      />
    </div>
  );
}
