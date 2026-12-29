import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { convexMock, LOADING } from "@/test/convex-mock";
import { signedInUser } from "@/test/fixtures";
import {
  createPlainTextNoteBody,
  type NoteBody,
} from "@/lib/note-inline-content";
import {
  editDraftClientKey,
  editDraftNoteIds,
  markLocalDraftDeleted,
  newDraftClientKey,
  readLocalDraft,
  takeDiscardOnUnmount,
  writeLocalDraft,
} from "@/lib/note-draft";
import { useChapterNotesData } from "./use-chapter-notes-data";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const chapterNotes = convexMock.query(api.noteVerseLinks.getNotesForChapter);
const serverDrafts = convexMock.query(api.noteDrafts.listForChapter);
const createNote = convexMock.mutation(api.notes.create);
const updateNote = convexMock.mutation(api.notes.update);
const removeNote = convexMock.mutation(api.notes.remove);

const USER = "user_1";
const body = { segments: [] } as unknown as NoteBody;

function refTo(
  book: string,
  chapter: number,
  startVerse: number,
  endVerse = startVerse,
) {
  return { book, chapter, startVerse, endVerse };
}

function savedNote(
  id: string,
  content: string,
  createdAt: number,
  tags: string[] = [],
) {
  return {
    _id: id as Id<"notes">,
    content,
    tags,
    createdAt,
    updatedAt: createdAt,
  };
}

interface DraftArgs {
  clientKey: string;
  noteId?: Id<"notes">;
  text: string;
  verseRef: ReturnType<typeof refTo>;
}

function serverDraft({ clientKey, noteId, text, verseRef }: DraftArgs) {
  return {
    _id: "draft_1" as Id<"noteDrafts">,
    createdAt: 0,
    clientKey,
    noteId,
    content: text,
    body: createPlainTextNoteBody(text),
    tags: [],
    ...verseRef,
    updatedAt: 5,
  };
}

/** Saves a draft on this device, as if the server hadn't confirmed it yet. */
function storeDraft({
  text,
  synced = false,
  ...draft
}: DraftArgs & { synced?: boolean }) {
  writeLocalDraft(USER, {
    ...draft,
    body: createPlainTextNoteBody(text),
    tags: [],
    updatedAt: 1,
    synced,
  });
}

describe("useChapterNotesData", () => {
  beforeEach(() => {
    convexMock.query(api.users.getMe).mockReturnValue(signedInUser(USER));
    chapterNotes.mockReturnValue([]);
    serverDrafts.mockReturnValue([]);
    localStorage.clear();
  });

  it("builds single-verse and passage note maps from chapter query data", () => {
    chapterNotes.mockReturnValue([
      {
        verseRef: refTo("Genesis", 1, 1),
        notes: [savedNote("note-1", "Single verse note", 10, ["creation"])],
      },
      {
        verseRef: refTo("Genesis", 1, 2, 3),
        notes: [savedNote("note-2", "Passage note", 20, ["context"])],
      },
    ]);

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));

    expect(chapterNotes).toHaveBeenCalledWith({
      book: "Genesis",
      chapter: 1,
    });
    expect(result.current.singleVerseNotes.get(1)).toEqual([
      {
        noteId: "note-1",
        content: "Single verse note",
        tags: ["creation"],
        verseRef: refTo("Genesis", 1, 1),
        createdAt: 10,
      },
    ]);
    expect(result.current.passageNotesByAnchor.get(2)).toEqual([
      {
        noteId: "note-2",
        content: "Passage note",
        tags: ["context"],
        verseRef: refTo("Genesis", 1, 2, 3),
        createdAt: 20,
      },
    ]);
    expect(result.current.verseToPassageAnchor.get(2)).toBe(2);
    expect(result.current.verseToPassageAnchor.get(3)).toBe(2);
    expect(result.current.chapterScopedNotes).toEqual([]);
  });

  it("maps a retargeted single-to-span note as a full passage hover range", () => {
    chapterNotes.mockReturnValue([
      {
        verseRef: refTo("John", 1, 12, 13),
        notes: [savedNote("note-was-single", "Children of God", 10)],
      },
    ]);

    const { result } = renderHook(() => useChapterNotesData("John", 1));

    expect(result.current.singleVerseNotes.get(12)).toBeUndefined();
    expect(result.current.passageNotesByAnchor.get(12)?.[0]?.verseRef).toEqual(
      refTo("John", 1, 12, 13),
    );
    expect(result.current.verseToPassageAnchor.get(12)).toBe(12);
    expect(result.current.verseToPassageAnchor.get(13)).toBe(12);
  });

  it("separates chapter-scoped notes from verse 1 notes", () => {
    chapterNotes.mockReturnValue([
      {
        verseRef: { ...refTo("John", 3, 1), scope: "chapter" },
        notes: [savedNote("chapter-note", "Whole chapter", 30, ["overview"])],
      },
      {
        verseRef: refTo("John", 3, 1),
        notes: [savedNote("verse-1-note", "Verse one only", 40)],
      },
    ]);

    const { result } = renderHook(() => useChapterNotesData("John", 3));

    expect(result.current.chapterScopedNotes).toEqual([
      {
        noteId: "chapter-note",
        content: "Whole chapter",
        tags: ["overview"],
        verseRef: { ...refTo("John", 3, 1), scope: "chapter" },
        createdAt: 30,
      },
    ]);
    expect(result.current.singleVerseNotes.get(1)).toEqual([
      {
        noteId: "verse-1-note",
        content: "Verse one only",
        tags: [],
        verseRef: refTo("John", 3, 1),
        createdAt: 40,
      },
    ]);
  });

  it("saves a new note and its verses in one mutation", async () => {
    createNote.mockResolvedValue("note-new" as Id<"notes">);

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));

    await act(async () => {
      await result.current.saveNewNote(refTo("Genesis", 1, 4, 5), body, [
        "promise",
      ]);
    });

    expect(createNote.mock.calls).toEqual([
      [
        expect.objectContaining({
          body,
          tags: ["promise"],
          verseRef: refTo("Genesis", 1, 4, 5),
        }),
      ],
    ]);
  });

  it("passes scope when creating a chapter-scoped note", async () => {
    createNote.mockResolvedValue("note-chapter" as Id<"notes">);

    const { result } = renderHook(() => useChapterNotesData("John", 3));

    await act(async () => {
      await result.current.saveNewNote(
        { ...refTo("John", 3, 1), scope: "chapter" },
        body,
        ["overview"],
      );
    });

    expect(createNote.mock.calls[0]?.[0].verseRef).toEqual({
      ...refTo("John", 3, 1),
      scope: "chapter",
    });
  });

  it("forwards edit and delete operations to their mutations", async () => {
    updateNote.mockResolvedValue(null);
    removeNote.mockResolvedValue(null);

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    const noteId = "note-7" as Id<"notes">;

    await act(async () => {
      await result.current.saveEditedNote(noteId, body, ["updated"]);
      await result.current.deleteNote(noteId);
    });

    expect(updateNote).toHaveBeenCalledWith({
      id: noteId,
      body,
      tags: ["updated"],
    });
    expect(removeNote).toHaveBeenCalledWith({ id: noteId });
  });

  it("forwards a retargeted verseRef on save edit", async () => {
    updateNote.mockResolvedValue(null);

    const { result } = renderHook(() => useChapterNotesData("John", 1));
    const noteId = "note-16" as Id<"notes">;
    const verseRef = refTo("John", 1, 16, 17);

    await act(async () => {
      await result.current.saveEditedNote(noteId, body, ["updated"], verseRef);
    });

    expect(updateNote).toHaveBeenCalledWith({
      id: noteId,
      body,
      tags: ["updated"],
      verseRef,
    });
  });

  it("clears the edit-draft local key after the note is deleted", async () => {
    removeNote.mockResolvedValue(null);
    const noteId = "note-7" as Id<"notes">;
    const key = editDraftClientKey(noteId);
    storeDraft({
      clientKey: key,
      noteId,
      text: "edit leftover",
      verseRef: refTo("Genesis", 1, 1),
      synced: true,
    });

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    await act(async () => {
      await result.current.deleteNote(noteId);
    });

    expect(readLocalDraft(USER, key)).toBeNull();
    takeDiscardOnUnmount(key);
  });

  it("drops an edit draft whose saved note no longer exists", () => {
    const noteId = "gone" as Id<"notes">;
    const key = editDraftClientKey(noteId);
    serverDrafts.mockReturnValue([
      serverDraft({
        clientKey: key,
        noteId,
        text: "stale",
        verseRef: refTo("Genesis", 1, 1),
      }),
    ]);
    storeDraft({
      clientKey: key,
      noteId,
      text: "stale",
      verseRef: refTo("Genesis", 1, 1),
    });

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    expect(result.current.chapterDrafts).toEqual([]);
    expect(readLocalDraft(USER, key)).toBeNull();
  });

  it("includes an unsynced local draft after the server list has settled", () => {
    const { result } = renderHook(() => useChapterNotesData("John", 1));
    expect(result.current.chapterDrafts).toEqual([]);
    expect(result.current.chapterDraftsReady).toBe(true);

    const key = newDraftClientKey("John", 1, "new:12:12");
    act(() => {
      storeDraft({
        clientKey: key,
        text: "Offline only draft v12",
        verseRef: refTo("John", 1, 12),
      });
    });

    expect(result.current.chapterDrafts).toEqual([
      expect.objectContaining({
        clientKey: key,
        content: "Offline only draft v12",
      }),
    ]);
  });

  it("includes an unsynced local draft while the server list is still loading", () => {
    serverDrafts.mockReturnValue(LOADING);
    const key = newDraftClientKey("John", 1, "new:12:12");
    storeDraft({
      clientKey: key,
      text: "Offline only draft v12",
      verseRef: refTo("John", 1, 12),
    });

    const { result } = renderHook(() => useChapterNotesData("John", 1));
    expect(result.current.chapterDraftsReady).toBe(false);
    expect(result.current.chapterDrafts).toEqual([
      expect.objectContaining({ content: "Offline only draft v12" }),
    ]);
  });

  it("includes an unsynced edit draft for the Edit-pencil ring", () => {
    chapterNotes.mockReturnValue([
      {
        verseRef: refTo("John", 1, 6),
        notes: [savedNote("note-6", "Saved six", 1)],
      },
    ]);
    const { result } = renderHook(() => useChapterNotesData("John", 1));
    const key = editDraftClientKey("note-6");
    act(() => {
      storeDraft({
        clientKey: key,
        noteId: "note-6" as Id<"notes">,
        text: "Saved six OFFLINE-EDIT",
        verseRef: refTo("John", 1, 6),
      });
    });

    expect(editDraftNoteIds(result.current.chapterDrafts)).toEqual(
      new Set(["note-6"]),
    );
  });

  it("drops a server draft from the merged list after a local delete", () => {
    const key = newDraftClientKey("John", 1, "new:12:12");
    serverDrafts.mockReturnValue([
      serverDraft({
        clientKey: key,
        text: "Offline only draft v12",
        verseRef: refTo("John", 1, 12),
      }),
    ]);
    const { result } = renderHook(() => useChapterNotesData("John", 1));
    expect(result.current.chapterDrafts).toEqual([
      expect.objectContaining({ clientKey: key }),
    ]);

    act(() => {
      markLocalDraftDeleted(USER, key);
    });

    expect(result.current.chapterDrafts).toEqual([]);
  });

  it("includes a server draft this device has never stored", () => {
    serverDrafts.mockReturnValue([
      serverDraft({
        clientKey: "new/Genesis/1/phone",
        text: "typed on my phone",
        verseRef: refTo("Genesis", 1, 1),
      }),
    ]);

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    expect(result.current.chapterDrafts).toEqual([
      expect.objectContaining({
        clientKey: "new/Genesis/1/phone",
        content: "typed on my phone",
      }),
    ]);
  });
});
