import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { chapterScopeVerseRef } from "@/components/notes/model/note-model";
import {
  chapterHasDraftRing,
  chapterNewDraftClientKey,
  draftHasLocalEdits,
  markDraftForDiscard,
  newestChapterNewDraft,
  noteDraftsOnServer,
  readLocalDraft,
  separateDraftClientKey,
  shouldCloseForRemoteDone,
  snapshotFromDraft,
  type PersistableDraft,
} from "@/lib/note-draft";

interface UseChapterNotesPanelOptions {
  book: string;
  chapter: number;
  notes: NoteWithRef[];
  onSaveNew: (
    verseRef: ReturnType<typeof chapterScopeVerseRef>,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  onSaveEdit: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  onDelete: (noteId: Id<"notes">) => Promise<void>;
  chapterDrafts?: PersistableDraft[];
  chapterDraftsReady?: boolean;
  chapterNotesReady?: boolean;
  userId?: string | null;
}

type ChapterNewDraftSlot = {
  clientKey: string;
  snapshot?: ReturnType<typeof snapshotFromDraft>;
  autoFocus: boolean;
};

function slotFromDraft(
  draft: PersistableDraft,
  autoFocus: boolean,
): ChapterNewDraftSlot {
  return {
    clientKey: draft.clientKey,
    snapshot: snapshotFromDraft(draft),
    autoFocus,
  };
}

export function useChapterNotesPanel({
  book,
  chapter,
  notes,
  onSaveNew,
  onSaveEdit,
  onDelete,
  chapterDrafts = [],
  chapterDraftsReady,
  chapterNotesReady,
  userId,
}: UseChapterNotesPanelOptions) {
  // PassageChapterView remounts per book/chapter, so no cross-chapter reset needed.
  const [open, setOpen] = useState(false);
  const [newDraftSlot, setNewDraftSlot] = useState<ChapterNewDraftSlot | null>(
    null,
  );
  const [editingId, setEditingId] = useState<Id<"notes"> | null>(null);
  // A new note and an edit can be open together, so each keeps its own flag.
  const [newDraftDirty, setNewDraftDirty] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  /** The note whose delete failed last, so its card can say so. */
  const [failedDeleteId, setFailedDeleteId] = useState<Id<"notes"> | null>(
    null,
  );

  const chapterRef = chapterScopeVerseRef(book, chapter);
  const drafting = newDraftSlot !== null;
  const overlayOpen = open || drafting;
  const draftsQueryReady = chapterDraftsReady ?? true;

  const newDraftSlotRef = useRef(newDraftSlot);
  useLayoutEffect(() => {
    newDraftSlotRef.current = newDraftSlot;
  }, [newDraftSlot]);
  const chapterDraftsRef = useRef(chapterDrafts);
  useLayoutEffect(() => {
    chapterDraftsRef.current = chapterDrafts;
  }, [chapterDrafts]);
  const hydrateSettledRef = useRef(false);
  const notesBaselineReadyRef = useRef(false);
  const seenNoteIdsRef = useRef(new Set<string>());
  const remoteDoneAppearedRef = useRef(false);
  const seenOnServerRef = useRef(new Set<string>());

  const restoreWaitingNewDraft = useCallback((autoFocus: boolean) => {
    const waiting = newestChapterNewDraft(chapterDraftsRef.current);
    if (!waiting) return false;
    setOpen(true);
    setNewDraftSlot((prev) => prev ?? slotFromDraft(waiting, autoFocus));
    return true;
  }, []);

  useLayoutEffect(() => {
    if (hydrateSettledRef.current) return;
    const waiting = newestChapterNewDraft(chapterDrafts);
    if (draftsQueryReady) hydrateSettledRef.current = true;
    if (!waiting) return;
    if (newDraftSlotRef.current) return;
    setOpen(true);
    setNewDraftSlot(slotFromDraft(waiting, false));
  }, [chapterDrafts, draftsQueryReady]);

  useEffect(() => {
    const onServer = noteDraftsOnServer(chapterDrafts, seenOnServerRef.current);
    if (!chapterNotesReady) return;
    const liveIds = new Set(notes.map((note) => String(note.noteId)));
    if (!notesBaselineReadyRef.current) {
      notesBaselineReadyRef.current = true;
      seenNoteIdsRef.current = liveIds;
      return;
    }
    for (const note of notes) {
      if (!seenNoteIdsRef.current.has(String(note.noteId))) {
        remoteDoneAppearedRef.current = true;
        break;
      }
    }
    seenNoteIdsRef.current = liveIds;

    const slot = newDraftSlotRef.current;
    if (!slot) {
      remoteDoneAppearedRef.current = false;
      return;
    }
    const local = userId ? readLocalDraft(userId, slot.clientKey) : null;
    if (
      !shouldCloseForRemoteDone({
        draftLeftServer:
          draftsQueryReady &&
          seenOnServerRef.current.has(slot.clientKey) &&
          !onServer.has(slot.clientKey),
        locallyEdited: draftHasLocalEdits(local, {
          body: slot.snapshot?.body,
        }),
        noteAppearedOnSpan: remoteDoneAppearedRef.current,
      })
    ) {
      return;
    }
    remoteDoneAppearedRef.current = false;
    markDraftForDiscard(slot.clientKey, userId);
    setNewDraftSlot(null);
    setNewDraftDirty(false);
  }, [
    chapterDrafts,
    chapterNotesReady,
    chapterRef,
    draftsQueryReady,
    notes,
    userId,
  ]);

  const openPanel = useCallback(() => {
    setOpen(true);
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    setNewDraftSlot(null);
    setEditingId(null);
    setNewDraftDirty(false);
    setEditDirty(false);
    setFailedDeleteId(null);
  }, []);

  const startDraft = useCallback(() => {
    setOpen(true);
    setNewDraftSlot((prev) => {
      if (prev) return prev;
      const waiting = newestChapterNewDraft(chapterDraftsRef.current);
      if (waiting) return slotFromDraft(waiting, true);
      return {
        clientKey: draftsQueryReady
          ? chapterNewDraftClientKey(book, chapter)
          : separateDraftClientKey({ book, chapter }),
        autoFocus: true,
      };
    });
  }, [book, chapter, draftsQueryReady]);

  const cancelDraft = useCallback(() => {
    setNewDraftSlot(null);
    setNewDraftDirty(false);
    if (notes.length === 0) setOpen(false);
  }, [notes.length]);

  const saveDraft = useCallback(
    async (body: NoteBody, tags: string[]) => {
      await onSaveNew(
        {
          book,
          chapter,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
        body,
        tags,
      );
      setNewDraftSlot(null);
      setNewDraftDirty(false);
      setOpen(true);
    },
    [book, chapter, onSaveNew],
  );

  const startEdit = useCallback((noteId: Id<"notes">) => {
    setOpen(true);
    setEditingId(noteId);
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditDirty(false);
  }, []);

  const saveEdit = useCallback(
    async (noteId: Id<"notes">, body: NoteBody, tags: string[]) => {
      await onSaveEdit(noteId, body, tags);
      setEditingId(null);
      setEditDirty(false);
    },
    [onSaveEdit],
  );

  const deleteNote = useCallback(
    async (noteId: Id<"notes">) => {
      setFailedDeleteId(null);
      try {
        await onDelete(noteId);
      } catch {
        setFailedDeleteId(noteId);
        return;
      }
      if (editingId === noteId) {
        setEditingId(null);
        setEditDirty(false);
      }
    },
    [editingId, onDelete],
  );

  /** Header chrome: open existing notes, or start a draft when empty. */
  const handleHeaderToggle = useCallback(() => {
    if (overlayOpen) {
      closePanel();
      return;
    }
    if (notes.length > 0) {
      openPanel();
      restoreWaitingNewDraft(true);
      return;
    }
    startDraft();
  }, [
    closePanel,
    notes.length,
    openPanel,
    overlayOpen,
    restoreWaitingNewDraft,
    startDraft,
  ]);

  return {
    chapterRef,
    notes,
    overlayOpen,
    open,
    drafting,
    newDraftClientKey:
      newDraftSlot?.clientKey ?? chapterNewDraftClientKey(book, chapter),
    newDraftSnapshot: newDraftSlot?.snapshot,
    newDraftAutoFocus: newDraftSlot?.autoFocus ?? true,
    chapterDrafts,
    hasChapterDraft: chapterHasDraftRing(chapterDrafts),
    editingId,
    dirty: newDraftDirty || editDirty,
    setNewDraftDirty,
    setEditDirty,
    failedDeleteId,
    openPanel,
    closePanel,
    startDraft,
    cancelDraft,
    saveDraft,
    startEdit,
    cancelEdit,
    saveEdit,
    deleteNote,
    handleHeaderToggle,
  };
}

export type ChapterNotesPanelState = ReturnType<typeof useChapterNotesPanel>;
