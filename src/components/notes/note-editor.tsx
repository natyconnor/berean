import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { useQuery } from "convex-helpers/react/cache";
import { useConvex } from "convex/react";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { TooltipButton } from "@/components/ui/tooltip-button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { PassageViewDialogs } from "@/components/passage/passage-view-dialogs";
import { BookOpen, X } from "lucide-react";
import { TagPicker } from "@/components/tags/tag-picker";
import { cn } from "@/lib/utils";
import { useStarterTagBadgeStyle } from "@/lib/tag-color-styles";
import { normalizeTags } from "@/lib/tag-utils";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import {
  nudgeVerseRange,
  type VerseRangeEnd,
  type VerseRangeNudge,
} from "@/lib/verse-range-nudge";
import { VerseRangeOverlayChip } from "@/components/notes/verse-range-overlay-chip";
import {
  normalizeNoteBody,
  noteBodyHasSubstantiveContent,
  noteBodyToPlainText,
  type NoteBody,
} from "@/lib/note-inline-content";
import { InlineVerseEditor } from "@/components/notes/editor/inline-verse-editor";
import { useNoteEditorTour } from "@/components/tutorial/use-note-editor-tour";
import { useFeatureHint } from "@/components/tutorial/use-feature-hint";
import { InlineFeatureCallout } from "@/components/tutorial/inline-feature-callout";
import { useOptionalStagedOnboarding } from "@/components/tutorial/staged-onboarding-context";
import { useNavigate } from "@tanstack/react-router";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import {
  shouldRevealStarterTags,
  shouldRevealVerseLinks,
} from "@/lib/staged-onboarding-thresholds";
import {
  formatCommandOrControlShortcut,
  isApplePlatform,
} from "@/lib/keyboard-shortcuts";
import {
  NOTE_DRAFT_SAVE_ERROR,
  editDraftHasChanges,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import { useNoteDraftAutosave } from "@/hooks/use-note-draft-autosave";
import { api } from "../../../convex/_generated/api";

const kbdShortcutChipClassName =
  "rounded border bg-muted px-1 py-0 text-[10px] font-medium leading-none text-muted-foreground";

function canFinishNote(convex: {
  connectionState: () => { isWebSocketConnected: boolean };
}): boolean {
  return convex.connectionState().isWebSocketConnected && navigator.onLine;
}

interface CurrentChapter {
  book: string;
  chapter: number;
}

interface NoteEditorProps {
  verseRef: VerseRef;
  initialContent?: string;
  initialBody?: NoteBody;
  initialTags?: string[];
  variant?: "default" | "passage" | "chapter";
  currentChapter?: CurrentChapter;
  onSave: (body: NoteBody, tags: string[]) => void | Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onFocusWithin?: () => void;
  /**
   * When set, the verse badge becomes the range overlay. New drafts and
   * saved-note edits on the passage both pass this. Dirty tracking for
   * snapshot remounts is `dirtyAsNewDraft`; saved edits use `rangeDirty`.
   */
  onRetargetVerse?: (
    nextRef: VerseRef,
    snapshot: { body: string; tags: string[] },
  ) => void;
  /** Force create-draft dirty tracking (has content) even after a snapshot remount. */
  dirtyAsNewDraft?: boolean;
  /** Verse-range change on a saved note that the body/tags diff cannot see. */
  rangeDirty?: boolean;
  /** When set, typing autosaves a draft under this key. */
  autosaveKey?: string;
  /** Saved note this editor is changing. Omit for a new note. */
  savedNote?: SavedNoteBaseline;
  draftNoteId?: Id<"notes">;
  /** False for auto-opened drafts so they do not steal the cursor (F24). */
  autoFocus?: boolean;
}

export function NoteEditor({
  verseRef,
  initialContent = "",
  initialBody,
  initialTags = [],
  variant = "default",
  currentChapter,
  onSave,
  onCancel,
  onDirtyChange,
  onFocusWithin,
  onRetargetVerse,
  dirtyAsNewDraft,
  rangeDirty = false,
  autosaveKey,
  savedNote,
  draftNoteId,
  autoFocus = true,
}: NoteEditorProps) {
  const [initialEditorBody] = useState<NoteBody>(() =>
    normalizeNoteBody(initialBody, initialContent),
  );
  const [normalizedInitialTags] = useState(() => normalizeTags(initialTags));
  const [body, setBody] = useState<NoteBody>(initialEditorBody);
  const [tags, setTags] = useState<string[]>(() => normalizeTags(initialTags));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const saveInFlightRef = useRef(false);
  const convex = useConvex();

  const catalog = useQuery(api.tags.listCatalog);
  const resolveTagStyle = useStarterTagBadgeStyle();
  const tour = useNoteEditorTour();
  const stagedOnboarding = useOptionalStagedOnboarding();
  const navigate = useNavigate();
  const verseLinkRevealReached = stagedOnboarding
    ? shouldRevealVerseLinks(stagedOnboarding.milestones)
    : false;
  const verseLinkHint = useFeatureHint(
    FEATURE_HINTS.VERSE_LINKS_AFTER_NOTES,
    verseLinkRevealReached,
  );
  const starterTagsRevealReached = stagedOnboarding
    ? shouldRevealStarterTags(stagedOnboarding.milestones)
    : false;
  // Only nudge the user about starter tags after they've added at least one
  // tag to this note in-session. This keeps the suggestion contextual to the
  // tag picker workflow they're already engaged in.
  const starterTagsHint = useFeatureHint(
    FEATURE_HINTS.STARTER_TAGS_AFTER_FIRST_TAG,
    starterTagsRevealReached && tags.length > 0,
  );

  const availableTags = useMemo(
    () => (catalog ?? []).map((entry) => entry.tag),
    [catalog],
  );

  const addTag = useCallback((tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
  }, []);

  const removeTag = useCallback((tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
  }, []);

  const failedDoneAttemptRef = useRef<number | null>(null);
  const onDraftSaveSuccess = useCallback((attempt: number) => {
    if (failedDoneAttemptRef.current === null) return;
    if (attempt <= failedDoneAttemptRef.current) return;
    failedDoneAttemptRef.current = null;
    setSaveError(null);
  }, []);
  const {
    saveFailed,
    getSaveAttempt,
    hasUnsavedDraft,
    discardOnUnmount,
    flush,
  } = useNoteDraftAutosave({
    enabled: Boolean(autosaveKey),
    clientKey: autosaveKey ?? "",
    noteId: draftNoteId,
    body,
    tags,
    verseRef,
    savedNote,
    onDraftSaveSuccess,
  });

  useEffect(() => {
    const clearSaveErrorIfDraftIsSynced = () => {
      if (!canFinishNote(convex) || hasUnsavedDraft()) return;
      failedDoneAttemptRef.current = null;
      setSaveError(null);
    };
    window.addEventListener("online", clearSaveErrorIfDraftIsSynced);
    const unsubscribe = convex.subscribeToConnectionState(
      clearSaveErrorIfDraftIsSynced,
    );
    return () => {
      window.removeEventListener("online", clearSaveErrorIfDraftIsSynced);
      unsubscribe();
    };
  }, [convex, hasUnsavedDraft]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const bodyRef = useRef(body);
  const tagsRef = useRef(tags);
  const editorAreaRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    bodyRef.current = body;
    tagsRef.current = tags;
  }, [body, tags]);

  const handleEditorChange = useCallback((nextBody: NoteBody) => {
    setBody(nextBody);
    failedDoneAttemptRef.current = null;
    setSaveError(null);
  }, []);

  const isNewNote =
    dirtyAsNewDraft ??
    (onRetargetVerse !== undefined || (!initialContent && !initialBody));

  useEffect(() => {
    if (!onDirtyChange) return;
    if (isNewNote) {
      onDirtyChange(noteBodyHasSubstantiveContent(body));
      return;
    }
    if (savedNote) {
      onDirtyChange(
        editDraftHasChanges({ body, tags, verseRef }, savedNote) || rangeDirty,
      );
      return;
    }
    const bodyChanged =
      noteBodyToPlainText(body) !== noteBodyToPlainText(initialEditorBody);
    const tagsChanged =
      tags.length !== normalizedInitialTags.length ||
      tags.some((t, i) => t !== normalizedInitialTags[i]);
    onDirtyChange(bodyChanged || tagsChanged || rangeDirty);
  }, [
    body,
    tags,
    verseRef,
    onDirtyChange,
    isNewNote,
    savedNote,
    initialEditorBody,
    normalizedInitialTags,
    rangeDirty,
  ]);

  const handleSave = useCallback(async () => {
    if (
      !noteBodyHasSubstantiveContent(bodyRef.current) ||
      saveInFlightRef.current
    ) {
      return;
    }

    if (!canFinishNote(convex)) {
      failedDoneAttemptRef.current = getSaveAttempt();
      setSaveError(NOTE_DRAFT_SAVE_ERROR);
      void flush();
      return;
    }

    saveInFlightRef.current = true;
    failedDoneAttemptRef.current = null;
    setSaveError(null);
    setIsSaving(true);
    const endSave = () => {
      saveInFlightRef.current = false;
      setIsSaving(false);
    };
    try {
      const flushed = await flush();
      if (!flushed) {
        endSave();
        return;
      }
      if (!canFinishNote(convex)) {
        failedDoneAttemptRef.current = getSaveAttempt();
        setSaveError(NOTE_DRAFT_SAVE_ERROR);
        endSave();
        return;
      }
      const latestBody = bodyRef.current;
      const latestTags = tagsRef.current;
      if (!noteBodyHasSubstantiveContent(latestBody)) {
        endSave();
        return;
      }
      await onSave(latestBody, latestTags);
      const committedStillLatest =
        JSON.stringify(bodyRef.current) === JSON.stringify(latestBody) &&
        tagsRef.current.join("\0") === latestTags.join("\0");
      if (committedStillLatest) discardOnUnmount();
      failedDoneAttemptRef.current = null;
      setSaveError(null);
    } catch {
      failedDoneAttemptRef.current = getSaveAttempt();
      setSaveError(NOTE_DRAFT_SAVE_ERROR);
      endSave();
    }
  }, [convex, discardOnUnmount, flush, getSaveAttempt, onSave]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (noteBodyHasSubstantiveContent(body)) {
          void handleSave();
        }
      }
    },
    [body, handleSave],
  );

  const handleVerseNudge = useCallback(
    (end: VerseRangeEnd, nudge: VerseRangeNudge) => {
      if (!onRetargetVerse || isSaving) return;
      const nextRef = nudgeVerseRange(verseRef, end, nudge);
      if (!nextRef) return;
      onRetargetVerse(nextRef, {
        body: noteBodyToPlainText(body),
        tags,
      });
    },
    [body, isSaving, onRetargetVerse, tags, verseRef],
  );

  const isPassage = variant === "passage";
  const isChapter = variant === "chapter";
  const canSave = noteBodyHasSubstantiveContent(body);
  const showSaving = isSaving && !saveFailed && !saveError;
  const shouldConfirmClose = savedNote
    ? editDraftHasChanges({ body, tags, verseRef }, savedNote) || rangeDirty
    : noteBodyHasSubstantiveContent(body);

  const handleRequestClose = useCallback(() => {
    if (shouldConfirmClose) {
      setConfirmOpen(true);
      return;
    }
    onCancel();
  }, [onCancel, shouldConfirmClose]);

  const handleConfirmClose = useCallback(() => {
    discardOnUnmount();
    setConfirmOpen(false);
    onCancel();
  }, [discardOnUnmount, onCancel]);

  const restoreEditorFocus = useCallback(() => {
    const root = editorAreaRef.current;
    if (!root) return;
    const editor = root.querySelector<HTMLElement>(
      'textarea, [contenteditable="true"], [contenteditable=""]',
    );
    if (!editor) return;
    editor.focus();
    if (
      editor instanceof HTMLTextAreaElement ||
      editor instanceof HTMLInputElement
    ) {
      const end = editor.value.length;
      editor.setSelectionRange(end, end);
      return;
    }
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }, []);

  return (
    <div
      className={cn(
        "space-y-3",
        "rounded-lg p-2.5 shadow-none",
        isPassage
          ? "bg-amber-50/90 dark:bg-[var(--cl-passage-surface)] cl-depth-3-passage cl-transition cl-editor-lift-passage cl-focus-bloom"
          : isChapter
            ? "border border-[oklch(0.72_0.06_200)] bg-[oklch(0.96_0.02_200)] dark:border-[oklch(0.55_0.07_200)/50] dark:bg-[oklch(0.28_0.035_200)] cl-depth-3 cl-transition cl-editor-lift cl-focus-bloom"
            : "bg-card cl-depth-3 cl-transition cl-editor-lift cl-focus-bloom",
      )}
      onKeyDown={handleKeyDown}
      onFocusCapture={onFocusWithin}
    >
      <div
        className={cn(
          "flex items-center",
          isChapter ? "justify-end" : "justify-between",
          onRetargetVerse && "overflow-visible",
        )}
      >
        {!isChapter ? (
          onRetargetVerse ? (
            <VerseRangeOverlayChip
              verseRef={verseRef}
              disabled={isSaving}
              onNudge={handleVerseNudge}
            />
          ) : (
            <Badge variant="secondary" className="text-xs">
              {isPassage ? <BookOpen className="h-3 w-3 shrink-0" /> : null}
              {formatVerseRef(verseRef)}
            </Badge>
          )
        ) : null}
        <TooltipButton
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={handleRequestClose}
          tooltip="Cancel"
          aria-label="Cancel"
        >
          <X className="h-3.5 w-3.5" />
        </TooltipButton>
      </div>

      <InlineFeatureCallout
        state={verseLinkHint}
        title="Link to other verses with @"
        description="Type @ followed by a chapter like Genesis 1, or a verse like Genesis 1:1, to drop in a clickable link inside your note."
      />

      <div ref={editorAreaRef}>
        <InlineVerseEditor
          initialBody={initialEditorBody}
          verseRef={verseRef}
          currentChapter={
            currentChapter ?? { book: verseRef.book, chapter: verseRef.chapter }
          }
          onChange={handleEditorChange}
          className={isChapter ? "min-h-[160px]" : "min-h-[96px]"}
          editorChrome="candlelight"
          tourId={tour.bodyTourId}
          tutorialPreviewText={tour.tutorialPreviewText}
          tutorialAnimateText={tour.tutorialAnimateText}
          tutorialPreviewQuery={tour.tutorialPreviewQuery}
          autoFocus={autoFocus}
        />
      </div>

      {saveError || saveFailed ? (
        <p className="text-xs text-destructive" role="status">
          {NOTE_DRAFT_SAVE_ERROR}
        </p>
      ) : null}

      <div className="space-y-2">
        <TagPicker
          availableTags={availableTags}
          selectedTags={tags}
          onAddTag={addTag}
          onRemoveTag={removeTag}
          resolveTagStyle={resolveTagStyle}
          inputPlaceholder="Add tag (press Enter or comma)"
          allowCreate
          popoverDropdown
          selectedTagBadgeClassName={cn(
            "text-xs",
            isPassage &&
              "border-amber-300 dark:border-[var(--cl-passage-line)]",
            isChapter &&
              "border-[oklch(0.72_0.06_200)] dark:border-[oklch(0.55_0.07_200)/50]",
          )}
          inputClassName={cn(
            "border-0 border-b rounded-none bg-transparent px-0 h-7",
            "border-border/50 focus:border-border/80",
            "focus-visible:ring-0 focus-visible:ring-offset-0",
            "placeholder:text-muted-foreground/50",
            isPassage &&
              "border-amber-300/60 focus:border-amber-400/70 dark:border-[var(--cl-passage-line)] dark:focus:border-[var(--cl-passage-ink-dim)]",
            isChapter &&
              "border-[oklch(0.72_0.06_200)/60] focus:border-[oklch(0.55_0.07_200)] dark:border-[oklch(0.55_0.07_200)/50]",
          )}
          tourId={tour.tagsTourId}
          tutorialPreviewTags={tour.tutorialPreviewTags}
          tutorialAnimatePreview={tour.tutorialAnimateTagPreview}
          trailingSlot={
            <>
              <Button variant="ghost" size="sm" onClick={handleRequestClose}>
                Cancel
              </Button>
              {canSave ? (
                <TooltipButton
                  variant="default"
                  size="sm"
                  onClick={() => {
                    void handleSave();
                  }}
                  disabled={showSaving}
                  tooltip={
                    showSaving
                      ? "Saving note…"
                      : `Done (${formatCommandOrControlShortcut("Enter")})`
                  }
                >
                  {showSaving ? "Saving…" : "Done"}
                </TooltipButton>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex" tabIndex={0}>
                      <Button variant="default" size="sm" disabled>
                        Done
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>Type a note first</TooltipContent>
                </Tooltip>
              )}
            </>
          }
        />
        <InlineFeatureCallout
          state={starterTagsHint}
          title="Want a head start on tags?"
          description="There's a set of starter tags in Settings. Pick the categories that match how you study."
          primaryActionLabel="Browse starter tags"
          onPrimaryAction={() => {
            void navigate({ to: "/settings" });
          }}
        />
      </div>

      <p className="flex flex-wrap items-center justify-end gap-1 text-xs text-muted-foreground">
        {isApplePlatform() ? (
          <>
            <kbd className={kbdShortcutChipClassName} aria-label="Command">
              ⌘
            </kbd>
            <kbd className={kbdShortcutChipClassName}>Enter</kbd>
          </>
        ) : (
          <>
            <kbd className={kbdShortcutChipClassName}>Ctrl</kbd>
            <span aria-hidden className="text-[10px] text-muted-foreground/80">
              +
            </span>
            <kbd className={kbdShortcutChipClassName}>Enter</kbd>
          </>
        )}
        <span>to finish</span>
      </p>
      <PassageViewDialogs
        open={confirmOpen}
        title={savedNote ? "Discard your changes?" : "Delete this draft?"}
        confirmLabel={savedNote ? "Discard" : "Delete"}
        onKeepEditing={() => setConfirmOpen(false)}
        onConfirm={handleConfirmClose}
        restoreFocus={restoreEditorFocus}
        dismissExempt
      />
    </div>
  );
}
