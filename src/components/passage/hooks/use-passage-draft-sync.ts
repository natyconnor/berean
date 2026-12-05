import {
  type Dispatch,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  draftHasLocalEdits,
  editDraftClientKey,
  markDraftForDiscard,
  newDraftClientKey,
  newDraftsToOpen,
  readLocalDraft,
  shouldCloseForRemoteDone,
  spanKeyForRef,
  verseRefsOverlap,
  type PersistableDraft,
} from "@/lib/note-draft";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import type {
  PassageNoteEditors,
  PassageNoteEditorsAction,
} from "./passage-note-editors";

function collectChapterNotes(
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): NoteWithRef[] {
  const notes: NoteWithRef[] = [];
  const seen = new Set<string>();
  for (const list of [singleVerseNotes, passageNotesByAnchor]) {
    for (const group of list.values()) {
      for (const note of group) {
        const id = String(note.noteId);
        if (seen.has(id)) continue;
        seen.add(id);
        notes.push(note);
      }
    }
  }
  return notes;
}

/**
 * Keeps the open note editors in step with saved drafts and notes that change
 * outside this view:
 *
 * - Compose mode reopens the chapter's saved new-note drafts.
 * - An edit editor whose note was deleted elsewhere closes.
 * - An auto-reopened draft closes once another device saves it as a note
 *   (Done there), and its note group opens instead (`onRemoteDone`).
 */
export function usePassageDraftSync({
  book,
  chapter,
  viewMode,
  chapterDrafts,
  draftsQueryReady,
  chapterNotesReady,
  singleVerseNotes,
  passageNotesByAnchor,
  userId,
  editorsRef,
  dispatch,
  onRemoteDone,
  closeRemoteEditor,
}: {
  book: string;
  chapter: number;
  viewMode: "compose" | "read";
  chapterDrafts: PersistableDraft[] | undefined;
  draftsQueryReady: boolean;
  chapterNotesReady: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  userId: string | null | undefined;
  /** The editor list as of the last render. */
  editorsRef: RefObject<PassageNoteEditors>;
  dispatch: Dispatch<PassageNoteEditorsAction>;
  /** Open the note groups for spans whose drafts were saved elsewhere. */
  onRemoteDone: (verseRefs: VerseRef[]) => void;
  /** Same teardown as a local cancel: drop the editor and its range highlight. */
  closeRemoteEditor: (key: string) => void;
}): void {
  const hydratedChapterRef = useRef<string | null>(null);
  const hydratedDraftKeysRef = useRef<Set<string>>(new Set());
  const hydrateSettledRef = useRef(false);
  const seenNoteIdsRef = useRef<Set<string>>(new Set());
  const seenNotesChapterRef = useRef<string | null>(null);
  const notesBaselineReadyRef = useRef(false);
  const seenNoteIdsForRemoteDoneRef = useRef<Set<string>>(new Set());
  const remoteDoneAppearedRefs = useRef<VerseRef[]>([]);
  const remoteDoneChapterRef = useRef<string | null>(null);

  // Reopen saved new-note drafts in compose mode.
  useLayoutEffect(() => {
    if (viewMode !== "compose") {
      hydratedChapterRef.current = null;
      hydratedDraftKeysRef.current = new Set();
      hydrateSettledRef.current = false;
      return;
    }
    if (chapterDrafts === undefined) return;
    const chapterKey = `${book}:${chapter}`;
    const chapterChanged = hydratedChapterRef.current !== chapterKey;
    if (chapterChanged) {
      hydratedChapterRef.current = chapterKey;
      hydratedDraftKeysRef.current = new Set();
      hydrateSettledRef.current = false;
    }

    if (hydrateSettledRef.current) return;

    const draftsForChapter = chapterDrafts.filter(
      (draft) =>
        draft.verseRef.book === book && draft.verseRef.chapter === chapter,
    );
    // Editors already open on this chapter stay, including any opened before
    // the drafts loaded; editors from another chapter close on dispatch.
    const openClientKeys = new Set<string>(hydratedDraftKeysRef.current);
    const openSpans = new Set<string>();
    for (const slot of editorsRef.current.editors.values()) {
      if (slot.kind !== "new") continue;
      if (slot.verseRef.book !== book || slot.verseRef.chapter !== chapter) {
        continue;
      }
      openClientKeys.add(
        slot.draftClientKey ?? newDraftClientKey(book, chapter, slot.editorKey),
      );
      openSpans.add(spanKeyForRef(slot.verseRef));
    }
    const toOpen = newDraftsToOpen({
      drafts: draftsForChapter,
      openClientKeys,
      openSpans,
    });
    for (const draft of draftsForChapter) {
      if (!draft.noteId) hydratedDraftKeysRef.current.add(draft.clientKey);
    }
    if (draftsQueryReady) hydrateSettledRef.current = true;
    if (!chapterChanged && toOpen.length === 0) return;

    // Draft list is an external Convex/localStorage snapshot.
    dispatch({ type: "hydrate", book, chapter, drafts: toOpen });
  }, [
    book,
    chapter,
    chapterDrafts,
    dispatch,
    draftsQueryReady,
    editorsRef,
    viewMode,
  ]);

  // Close edit editors whose notes were deleted elsewhere.
  useEffect(() => {
    const chapterKey = `${book}:${chapter}`;
    if (seenNotesChapterRef.current !== chapterKey) {
      seenNotesChapterRef.current = chapterKey;
      seenNoteIdsRef.current = new Set();
    }
    const live = new Set<string>();
    for (const notes of singleVerseNotes.values()) {
      for (const note of notes) live.add(String(note.noteId));
    }
    for (const notes of passageNotesByAnchor.values()) {
      for (const note of notes) live.add(String(note.noteId));
    }
    const gone: string[] = [];
    for (const id of seenNoteIdsRef.current) {
      if (!live.has(id)) gone.push(id);
    }
    seenNoteIdsRef.current = live;
    if (gone.length === 0) return;
    const toDrop: string[] = [];
    for (const [key, slot] of editorsRef.current.editors) {
      if (slot.kind !== "edit") continue;
      if (!gone.includes(String(slot.noteId))) continue;
      markDraftForDiscard(editDraftClientKey(slot.noteId), userId);
      toDrop.push(key);
    }
    if (toDrop.length === 0) return;
    dispatch({ type: "remove", keys: toDrop });
  }, [
    book,
    chapter,
    dispatch,
    editorsRef,
    passageNotesByAnchor,
    singleVerseNotes,
    userId,
  ]);

  // Close an auto-reopened draft once another device saved it as a note.
  useEffect(() => {
    const chapterKey = `${book}:${chapter}`;
    if (remoteDoneChapterRef.current !== chapterKey) {
      remoteDoneChapterRef.current = chapterKey;
      notesBaselineReadyRef.current = false;
      seenNoteIdsForRemoteDoneRef.current = new Set();
      remoteDoneAppearedRefs.current = [];
    }
    const liveNotes = collectChapterNotes(
      singleVerseNotes,
      passageNotesByAnchor,
    );
    const liveIds = new Set(liveNotes.map((note) => String(note.noteId)));
    if (!chapterNotesReady) return;
    if (!notesBaselineReadyRef.current) {
      notesBaselineReadyRef.current = true;
      seenNoteIdsForRemoteDoneRef.current = liveIds;
      return;
    }
    for (const note of liveNotes) {
      if (seenNoteIdsForRemoteDoneRef.current.has(String(note.noteId))) {
        continue;
      }
      remoteDoneAppearedRefs.current.push(note.verseRef);
    }
    seenNoteIdsForRemoteDoneRef.current = liveIds;

    const draftKeys = new Set(
      (chapterDrafts ?? []).map((draft) => draft.clientKey),
    );
    const toClose: Array<{
      key: string;
      verseRef: VerseRef;
      clientKey: string;
    }> = [];
    for (const [key, slot] of editorsRef.current.editors) {
      if (slot.kind !== "new" || slot.autoFocus !== false) continue;
      const clientKey =
        slot.draftClientKey ?? newDraftClientKey(book, chapter, slot.editorKey);
      const local = userId ? readLocalDraft(userId, clientKey) : null;
      const opened = { body: slot.snapshot?.body };
      const appeared = remoteDoneAppearedRefs.current.find((ref) =>
        verseRefsOverlap(ref, slot.verseRef),
      );
      if (
        !shouldCloseForRemoteDone({
          draftStillPresent: draftKeys.has(clientKey),
          locallyEdited: draftHasLocalEdits(local, opened),
          noteAppearedOnSpan: appeared !== undefined,
          local,
        })
      ) {
        continue;
      }
      toClose.push({ key, verseRef: appeared ?? slot.verseRef, clientKey });
    }
    if (toClose.length === 0) return;

    for (const item of toClose) {
      markDraftForDiscard(item.clientKey, userId);
      closeRemoteEditor(item.key);
    }
    onRemoteDone(toClose.map((item) => item.verseRef));
  }, [
    book,
    chapter,
    chapterDrafts,
    chapterNotesReady,
    closeRemoteEditor,
    editorsRef,
    onRemoteDone,
    passageNotesByAnchor,
    singleVerseNotes,
    userId,
  ]);
}
