import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useStableActions } from "@/hooks/use-stable-actions";
import { logInteraction } from "@/lib/dev-log";
import { saveStamp } from "@/lib/server-clock";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  buildChapterScopedNotes,
  buildPassageNotesByAnchor,
  buildSingleVerseNotes,
  buildVerseToPassageAnchor,
} from "@/components/notes/model/note-model";
import {
  clearLocalDraft,
  editDraftClientKey,
  getLocalDraftsEpoch,
  isOrphanEditDraft,
  listLocalDeletedAtByClientKey,
  listLocalDraftsForChapter,
  markDraftForDiscard,
  mergeChapterDrafts,
  persistableFromServerDraft,
  subscribeLocalDrafts,
  verseRefFromDraft,
  type PersistableDraft,
} from "@/lib/note-draft";

export function useChapterNotesData(book: string, chapter: number) {
  const chapterNotesResult = useQuery(api.noteVerseLinks.getNotesForChapter, {
    book,
    chapter,
  });
  const chapterDraftsResult = useQuery(api.noteDrafts.listForChapter, {
    book,
    chapter,
  });
  const me = useQuery(api.users.getMe);
  const userId = me?.id;
  const createNote = useMutation(api.notes.create);
  const updateNote = useMutation(api.notes.update);
  const removeNote = useMutation(api.notes.remove);

  const chapterNotes = chapterNotesResult;
  const localDraftsEpoch = useSyncExternalStore(
    subscribeLocalDrafts,
    getLocalDraftsEpoch,
    getLocalDraftsEpoch,
  );
  const liveNoteIds = useMemo(() => {
    if (chapterNotesResult === undefined) return null;
    return new Set(
      chapterNotesResult.flatMap((entry) =>
        entry.notes.map((note) => String(note._id)),
      ),
    );
  }, [chapterNotesResult]);
  const chapterDrafts = useMemo((): PersistableDraft[] => {
    void localDraftsEpoch;
    const server =
      chapterDraftsResult === undefined
        ? null
        : chapterDraftsResult.map(persistableFromServerDraft);
    const locals = userId
      ? listLocalDraftsForChapter(userId, book, chapter)
      : [];
    const deletedAtByClientKey = userId
      ? listLocalDeletedAtByClientKey(userId)
      : new Map<string, number>();
    return mergeChapterDrafts({
      server,
      locals,
      deletedAtByClientKey,
      liveNoteIds,
    });
  }, [
    book,
    chapter,
    chapterDraftsResult,
    liveNoteIds,
    localDraftsEpoch,
    userId,
  ]);
  const chapterDraftsReady = chapterDraftsResult !== undefined;
  const chapterNotesReady = chapterNotesResult !== undefined;

  useEffect(() => {
    if (!userId || liveNoteIds === null) return;
    if (chapterDraftsResult) {
      for (const row of chapterDraftsResult) {
        if (isOrphanEditDraft(row, liveNoteIds)) {
          clearLocalDraft(userId, row.clientKey);
        }
      }
    }
    for (const local of listLocalDraftsForChapter(userId, book, chapter)) {
      if (isOrphanEditDraft(local, liveNoteIds)) {
        clearLocalDraft(userId, local.clientKey);
      }
    }
  }, [
    book,
    chapter,
    chapterDraftsResult,
    liveNoteIds,
    localDraftsEpoch,
    userId,
  ]);

  const chapterScopedNotes = useMemo(
    () => buildChapterScopedNotes(chapterNotes),
    [chapterNotes],
  );
  const singleVerseNotes = useMemo(
    () => buildSingleVerseNotes(chapterNotes),
    [chapterNotes],
  );
  const passageNotesByAnchor = useMemo(
    () => buildPassageNotesByAnchor(chapterNotes),
    [chapterNotes],
  );
  const verseToPassageAnchor = useMemo(
    () => buildVerseToPassageAnchor(chapterNotes),
    [chapterNotes],
  );

  const saveNewNote = async (
    verseRef: VerseRef,
    body: NoteBody,
    tags: string[],
  ) => {
    logInteraction("notes", "create-started", {
      book: verseRef.book,
      chapter: verseRef.chapter,
      startVerse: verseRef.startVerse,
      endVerse: verseRef.endVerse,
      scope: verseRef.scope,
      tagCount: tags.length,
    });
    try {
      // One save, so an interruption can't leave a note without its verse.
      const noteId = await createNote({
        body,
        tags,
        verseRef: verseRefFromDraft(verseRef),
        ...saveStamp(),
      });
      logInteraction("notes", "created", {
        noteId,
        book: verseRef.book,
        chapter: verseRef.chapter,
        startVerse: verseRef.startVerse,
        endVerse: verseRef.endVerse,
        scope: verseRef.scope,
        tagCount: tags.length,
      });
    } catch (error) {
      logInteraction("notes", "create-failed", {
        book: verseRef.book,
        chapter: verseRef.chapter,
        startVerse: verseRef.startVerse,
        endVerse: verseRef.endVerse,
        scope: verseRef.scope,
        message: error instanceof Error ? error.message : "unknown-error",
        tagCount: tags.length,
      });
      throw error;
    }
  };

  const saveEditedNote = async (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
    verseRef?: VerseRef,
  ) => {
    logInteraction("notes", "update-started", {
      noteId,
      tagCount: tags.length,
      ...(verseRef
        ? {
            book: verseRef.book,
            chapter: verseRef.chapter,
            startVerse: verseRef.startVerse,
            endVerse: verseRef.endVerse,
          }
        : {}),
    });
    try {
      await updateNote({
        id: noteId,
        body,
        tags,
        ...(verseRef ? { verseRef } : {}),
      });
      logInteraction("notes", "updated", {
        noteId,
        tagCount: tags.length,
        ...(verseRef
          ? {
              book: verseRef.book,
              chapter: verseRef.chapter,
              startVerse: verseRef.startVerse,
              endVerse: verseRef.endVerse,
            }
          : {}),
      });
    } catch (error) {
      logInteraction("notes", "update-failed", {
        noteId,
        message: error instanceof Error ? error.message : "unknown-error",
        tagCount: tags.length,
      });
      throw error;
    }
  };

  const deleteNote = async (noteId: Id<"notes">) => {
    logInteraction("notes", "delete-started", { noteId });
    try {
      await removeNote({ id: noteId });
      markDraftForDiscard(editDraftClientKey(noteId), userId);
      logInteraction("notes", "deleted", { noteId });
    } catch (error) {
      logInteraction("notes", "delete-failed", {
        noteId,
        message: error instanceof Error ? error.message : "unknown-error",
      });
      throw error;
    }
  };

  // The same functions on every render, so the handlers built on them are too.
  const noteActions = useStableActions({
    saveNewNote,
    saveEditedNote,
    deleteNote,
  });

  return {
    chapterScopedNotes,
    singleVerseNotes,
    passageNotesByAnchor,
    verseToPassageAnchor,
    chapterDrafts,
    chapterDraftsReady,
    chapterNotesReady,
    userId,
    ...noteActions,
  };
}
