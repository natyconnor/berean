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
const findOrCreateRef = convexMock.mutation(api.verseRefs.findOrCreate);
const linkNote = convexMock.mutation(api.noteVerseLinks.link);

const USER = "user_1";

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
        verseRef: {
          book: "Genesis",
          chapter: 1,
          startVerse: 1,
          endVerse: 1,
        },
        notes: [
          {
            _id: "note-1" as Id<"notes">,
            content: "Single verse note",
            tags: ["creation"],
            createdAt: 10,
            updatedAt: 10,
          },
        ],
      },
      {
        verseRef: {
          book: "Genesis",
          chapter: 1,
          startVerse: 2,
          endVerse: 3,
        },
        notes: [
          {
            _id: "note-2" as Id<"notes">,
            content: "Passage note",
            tags: ["context"],
            createdAt: 20,
            updatedAt: 20,
          },
        ],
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
        verseRef: {
          book: "Genesis",
          chapter: 1,
          startVerse: 1,
          endVerse: 1,
        },
        createdAt: 10,
      },
    ]);
    expect(result.current.passageNotesByAnchor.get(2)).toEqual([
      {
        noteId: "note-2",
        content: "Passage note",
        tags: ["context"],
        verseRef: {
          book: "Genesis",
          chapter: 1,
          startVerse: 2,
          endVerse: 3,
        },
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
        verseRef: {
          book: "John",
          chapter: 1,
          startVerse: 12,
          endVerse: 13,
        },
        notes: [
          {
            _id: "note-was-single" as Id<"notes">,
            content: "Children of God",
            tags: [],
            createdAt: 10,
            updatedAt: 20,
          },
        ],
      },
    ]);

    const { result } = renderHook(() => useChapterNotesData("John", 1));

    expect(result.current.singleVerseNotes.get(12)).toBeUndefined();
    expect(result.current.passageNotesByAnchor.get(12)?.[0]?.verseRef).toEqual({
      book: "John",
      chapter: 1,
      startVerse: 12,
      endVerse: 13,
    });
    expect(result.current.verseToPassageAnchor.get(12)).toBe(12);
    expect(result.current.verseToPassageAnchor.get(13)).toBe(12);
  });

  it("separates chapter-scoped notes from verse 1 notes", () => {
    chapterNotes.mockReturnValue([
      {
        verseRef: {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
        notes: [
          {
            _id: "chapter-note" as Id<"notes">,
            content: "Whole chapter",
            tags: ["overview"],
            createdAt: 30,
            updatedAt: 30,
          },
        ],
      },
      {
        verseRef: {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
        },
        notes: [
          {
            _id: "verse-1-note" as Id<"notes">,
            content: "Verse one only",
            tags: [],
            createdAt: 40,
            updatedAt: 40,
          },
        ],
      },
    ]);

    const { result } = renderHook(() => useChapterNotesData("John", 3));

    expect(result.current.chapterScopedNotes).toEqual([
      {
        noteId: "chapter-note",
        content: "Whole chapter",
        tags: ["overview"],
        verseRef: {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
        createdAt: 30,
      },
    ]);
    expect(result.current.singleVerseNotes.get(1)).toEqual([
      {
        noteId: "verse-1-note",
        content: "Verse one only",
        tags: [],
        verseRef: {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
        },
        createdAt: 40,
      },
    ]);
  });

  it("creates and links a new note in order", async () => {
    const callOrder: string[] = [];
    createNote.mockImplementation(() => {
      callOrder.push("create");
      return Promise.resolve("note-new" as Id<"notes">);
    });
    findOrCreateRef.mockImplementation(() => {
      callOrder.push("findRef");
      return Promise.resolve("ref-1" as Id<"verseRefs">);
    });
    linkNote.mockImplementation(() => {
      callOrder.push("link");
      return Promise.resolve("link-1" as Id<"noteVerseLinks">);
    });

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    const body = { segments: [] } as unknown as NoteBody;

    await act(async () => {
      await result.current.saveNewNote(
        {
          book: "Genesis",
          chapter: 1,
          startVerse: 4,
          endVerse: 5,
        },
        body,
        ["promise"],
      );
    });

    expect(createNote).toHaveBeenCalledWith(
      expect.objectContaining({
        body,
        tags: ["promise"],
      }),
    );
    expect(findOrCreateRef).toHaveBeenCalledWith({
      book: "Genesis",
      chapter: 1,
      startVerse: 4,
      endVerse: 5,
    });
    expect(linkNote).toHaveBeenCalledWith({
      noteId: "note-new",
      verseRefId: "ref-1",
    });
    expect(callOrder).toEqual(["create", "findRef", "link"]);
  });

  it("passes scope when creating a chapter-scoped note", async () => {
    createNote.mockResolvedValue("note-chapter" as Id<"notes">);
    findOrCreateRef.mockResolvedValue("ref-chapter" as Id<"verseRefs">);
    linkNote.mockResolvedValue("link-chapter" as Id<"noteVerseLinks">);

    const { result } = renderHook(() => useChapterNotesData("John", 3));
    const body = { segments: [] } as unknown as NoteBody;

    await act(async () => {
      await result.current.saveNewNote(
        {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
        body,
        ["overview"],
      );
    });

    expect(findOrCreateRef).toHaveBeenCalledWith({
      book: "John",
      chapter: 3,
      startVerse: 1,
      endVerse: 1,
      scope: "chapter",
    });
  });

  it("forwards edit and delete operations to their mutations", async () => {
    updateNote.mockResolvedValue(null);
    removeNote.mockResolvedValue(null);

    const { result } = renderHook(() => useChapterNotesData("Genesis", 1));
    const body = { segments: [] } as unknown as NoteBody;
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
    const body = { segments: [] } as unknown as NoteBody;
    const noteId = "note-16" as Id<"notes">;
    const verseRef = {
      book: "John",
      chapter: 1,
      startVerse: 16,
      endVerse: 17,
    };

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
    writeLocalDraft(USER, {
      clientKey: key,
      noteId,
      body: createPlainTextNoteBody("edit leftover"),
      tags: [],
      verseRef: {
        book: "Genesis",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
      },
      updatedAt: 1,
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
      {
        _id: "draft_1" as Id<"noteDrafts">,
        createdAt: 0,
        clientKey: key,
        noteId,
        content: "stale",
        body: createPlainTextNoteBody("stale"),
        tags: [],
        book: "Genesis",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
        updatedAt: 5,
      },
    ]);
    writeLocalDraft(USER, {
      clientKey: key,
      noteId,
      body: createPlainTextNoteBody("stale"),
      tags: [],
      verseRef: {
        book: "Genesis",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
      },
      updatedAt: 5,
      synced: false,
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
      writeLocalDraft(USER, {
        clientKey: key,
        body: createPlainTextNoteBody("Offline only draft v12"),
        tags: [],
        verseRef: {
          book: "John",
          chapter: 1,
          startVerse: 12,
          endVerse: 12,
        },
        updatedAt: 1,
        synced: false,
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
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("Offline only draft v12"),
      tags: [],
      verseRef: {
        book: "John",
        chapter: 1,
        startVerse: 12,
        endVerse: 12,
      },
      updatedAt: 1,
      synced: false,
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
        verseRef: {
          book: "John",
          chapter: 1,
          startVerse: 6,
          endVerse: 6,
        },
        notes: [
          {
            _id: "note-6" as Id<"notes">,
            content: "Saved six",
            tags: [],
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
    ]);
    const { result } = renderHook(() => useChapterNotesData("John", 1));
    const key = editDraftClientKey("note-6");
    act(() => {
      writeLocalDraft(USER, {
        clientKey: key,
        noteId: "note-6",
        body: createPlainTextNoteBody("Saved six OFFLINE-EDIT"),
        tags: [],
        verseRef: {
          book: "John",
          chapter: 1,
          startVerse: 6,
          endVerse: 6,
        },
        updatedAt: 2,
        synced: false,
      });
    });

    expect(editDraftNoteIds(result.current.chapterDrafts)).toEqual(
      new Set(["note-6"]),
    );
  });

  it("drops a server draft from the merged list after a local delete", () => {
    const key = newDraftClientKey("John", 1, "new:12:12");
    serverDrafts.mockReturnValue([
      {
        _id: "draft_1" as Id<"noteDrafts">,
        createdAt: 0,
        clientKey: key,
        content: "Offline only draft v12",
        body: createPlainTextNoteBody("Offline only draft v12"),
        tags: [],
        book: "John",
        chapter: 1,
        startVerse: 12,
        endVerse: 12,
        updatedAt: 5,
      },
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
      {
        _id: "draft_1" as Id<"noteDrafts">,
        createdAt: 0,
        clientKey: "new/Genesis/1/phone",
        content: "typed on my phone",
        body: createPlainTextNoteBody("typed on my phone"),
        tags: [],
        book: "Genesis",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
        updatedAt: 88,
      },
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
