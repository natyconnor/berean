import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import {
  chapterNewDraftClientKey,
  clearLocalDraft,
  readLocalDraft,
  takeDiscardOnUnmount,
  writeLocalDraft,
  type PersistableDraft,
} from "@/lib/note-draft";
import { useChapterNotesPanel } from "./use-chapter-notes-panel";

const body = { segments: [] } as unknown as NoteBody;
const USER = "user_1";
const CHAPTER_KEY = chapterNewDraftClientKey("John", 3);

function makeNote(
  overrides: Partial<NoteWithRef> & Pick<NoteWithRef, "noteId" | "content">,
): NoteWithRef {
  return {
    tags: [],
    createdAt: 1,
    verseRef: {
      book: "John",
      chapter: 3,
      startVerse: 1,
      endVerse: 1,
      scope: "chapter",
    },
    ...overrides,
  };
}

function chapterDraft(args: {
  clientKey?: string;
  text: string;
  updatedAt?: number;
  noteId?: string;
}): PersistableDraft {
  return {
    clientKey: args.clientKey ?? CHAPTER_KEY,
    ...(args.noteId ? { noteId: args.noteId } : {}),
    body: createPlainTextNoteBody(args.text),
    content: args.text,
    tags: [],
    verseRef: {
      book: "John",
      chapter: 3,
      startVerse: 1,
      endVerse: 1,
      scope: "chapter",
    },
    updatedAt: args.updatedAt ?? 10,
  };
}

function panelOptions(
  overrides: Partial<Parameters<typeof useChapterNotesPanel>[0]> = {},
) {
  return {
    book: "John",
    chapter: 3,
    notes: [] as NoteWithRef[],
    onSaveNew: vi.fn().mockResolvedValue(undefined),
    onSaveEdit: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue(undefined),
    userId: USER,
    chapterDraftsReady: true,
    chapterNotesReady: true,
    ...overrides,
  };
}

describe("useChapterNotesPanel", () => {
  afterEach(() => {
    clearLocalDraft(USER, CHAPTER_KEY);
    takeDiscardOnUnmount(CHAPTER_KEY);
  });

  it("opens existing notes from the header chrome and collapses when toggled", () => {
    const notes = [makeNote({ noteId: "n1" as Id<"notes">, content: "A" })];

    const { result } = renderHook(() =>
      useChapterNotesPanel(panelOptions({ notes })),
    );

    expect(result.current.overlayOpen).toBe(false);

    act(() => {
      result.current.handleHeaderToggle();
    });
    expect(result.current.overlayOpen).toBe(true);
    expect(result.current.drafting).toBe(false);

    act(() => {
      result.current.handleHeaderToggle();
    });
    expect(result.current.overlayOpen).toBe(false);
  });

  it("starts a draft from the header when there are no chapter notes", () => {
    const { result } = renderHook(() => useChapterNotesPanel(panelOptions()));

    act(() => {
      result.current.handleHeaderToggle();
    });

    expect(result.current.overlayOpen).toBe(true);
    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftClientKey).toBe(CHAPTER_KEY);
  });

  it("keeps the overlay open after saving a draft", async () => {
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ notes }) =>
        useChapterNotesPanel(
          panelOptions({
            notes,
            onSaveNew,
          }),
        ),
      { initialProps: { notes: [] as NoteWithRef[] } },
    );

    act(() => {
      result.current.startDraft();
    });

    await act(async () => {
      await result.current.saveDraft(body, ["tag"]);
    });

    expect(onSaveNew).toHaveBeenCalled();
    expect(result.current.drafting).toBe(false);
    expect(result.current.open).toBe(true);

    rerender({
      notes: [makeNote({ noteId: "n1" as Id<"notes">, content: "Saved" })],
    });
    expect(result.current.overlayOpen).toBe(true);
  });

  it("restores a waiting new chapter draft when the panel reopens", () => {
    const waiting = chapterDraft({ text: "keep me" });
    const { result } = renderHook(() =>
      useChapterNotesPanel(
        panelOptions({
          chapterDrafts: [waiting],
          chapterDraftsReady: true,
          chapterNotesReady: true,
        }),
      ),
    );

    expect(result.current.drafting).toBe(true);

    act(() => {
      result.current.closePanel();
    });
    expect(result.current.overlayOpen).toBe(false);
    expect(result.current.drafting).toBe(false);

    act(() => {
      result.current.handleHeaderToggle();
    });
    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftClientKey).toBe(waiting.clientKey);
    expect(result.current.newDraftSnapshot?.body).toBe("keep me");
  });

  it("opens the panel with a waiting new chapter draft on load (F26)", () => {
    const waiting = chapterDraft({ text: "typed on the other device" });
    const { result } = renderHook(() =>
      useChapterNotesPanel(
        panelOptions({
          chapterDrafts: [waiting],
        }),
      ),
    );

    expect(result.current.overlayOpen).toBe(true);
    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftAutoFocus).toBe(false);
    expect(result.current.newDraftSnapshot?.body).toBe(
      "typed on the other device",
    );
  });

  it("does not live-open a chapter draft that appears after settle (F25)", () => {
    const later = chapterDraft({ text: "started elsewhere" });
    const { result, rerender } = renderHook(
      (chapterDrafts: PersistableDraft[]) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts,
            chapterDraftsReady: true,
          }),
        ),
      { initialProps: [] as PersistableDraft[] },
    );

    expect(result.current.drafting).toBe(false);

    rerender([later]);
    expect(result.current.drafting).toBe(false);
    expect(result.current.overlayOpen).toBe(false);
  });

  it("opens a server draft that arrives as part of the first ready load", () => {
    const waiting = chapterDraft({ text: "offline then server" });
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; ready: boolean }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            chapterDraftsReady: props.ready,
          }),
        ),
      { initialProps: { drafts: [] as PersistableDraft[], ready: false } },
    );

    expect(result.current.drafting).toBe(false);

    rerender({ drafts: [waiting], ready: true });
    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftClientKey).toBe(waiting.clientKey);
  });

  it("opens the new-note draft and leaves an edit draft closed (F27)", () => {
    const saved = makeNote({
      noteId: "n-edit" as Id<"notes">,
      content: "saved chapter note",
    });
    const { result } = renderHook(() =>
      useChapterNotesPanel(
        panelOptions({
          notes: [saved],
          chapterDrafts: [
            chapterDraft({ text: "new chapter thought" }),
            chapterDraft({
              clientKey: "edit/n-edit",
              noteId: "n-edit",
              text: "edit stays closed",
            }),
          ],
        }),
      ),
    );

    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftSnapshot?.body).toBe("new chapter thought");
    expect(result.current.editingId).toBeNull();

    act(() => {
      result.current.startEdit(saved.noteId);
    });
    expect(result.current.drafting).toBe(true);
    expect(result.current.editingId).toBe(saved.noteId);
  });

  it("picks up the same unfinished new chapter draft instead of starting a second (F28)", () => {
    const phone = chapterDraft({
      clientKey: "new/John/3/phone",
      text: "from the phone",
      updatedAt: 4,
    });
    const canonical = chapterDraft({
      text: "newer on this device",
      updatedAt: 9,
    });
    const { result } = renderHook(() =>
      useChapterNotesPanel(
        panelOptions({
          notes: [makeNote({ noteId: "n1" as Id<"notes">, content: "A" })],
          chapterDrafts: [phone, canonical],
          chapterDraftsReady: true,
        }),
      ),
    );

    expect(result.current.newDraftClientKey).toBe(canonical.clientKey);

    act(() => {
      result.current.closePanel();
    });
    act(() => {
      result.current.startDraft();
    });
    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftClientKey).toBe(canonical.clientKey);
    expect(result.current.newDraftSnapshot?.body).toBe("newer on this device");
  });

  it("closes the editor on remote Done when this device did not type", () => {
    const waiting = chapterDraft({ text: "shared" });
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; notes: NoteWithRef[] }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            notes: props.notes,
            onSaveNew,
            chapterDraftsReady: true,
            chapterNotesReady: true,
          }),
        ),
      {
        initialProps: {
          drafts: [waiting],
          notes: [] as NoteWithRef[],
        },
      },
    );

    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [],
      notes: [makeNote({ noteId: "n-done" as Id<"notes">, content: "shared" })],
    });

    expect(result.current.drafting).toBe(false);
    expect(result.current.open).toBe(true);
    expect(onSaveNew).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(waiting.clientKey)).toBe(true);
  });

  it("closes the editor on remote Done when the saved note arrives before the draft disappears", () => {
    const waiting = chapterDraft({ text: "shared" });
    const saved = makeNote({
      noteId: "n-done-live" as Id<"notes">,
      content: "shared",
    });
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; notes: NoteWithRef[] }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            notes: props.notes,
            onSaveNew,
            chapterDraftsReady: true,
            chapterNotesReady: true,
          }),
        ),
      {
        initialProps: {
          drafts: [waiting],
          notes: [] as NoteWithRef[],
        },
      },
    );

    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [waiting],
      notes: [saved],
    });
    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [],
      notes: [saved],
    });

    expect(result.current.drafting).toBe(false);
    expect(result.current.open).toBe(true);
    expect(onSaveNew).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(waiting.clientKey)).toBe(true);
  });

  it("closes the editor on remote Done after a range-only change", () => {
    const waiting = chapterDraft({ text: "shared" });
    const rangedRef = { ...waiting.verseRef, endVerse: 3 };
    writeLocalDraft(USER, {
      clientKey: waiting.clientKey,
      body: createPlainTextNoteBody("shared"),
      tags: [],
      verseRef: rangedRef,
      updatedAt: 20,
      synced: false,
    });
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; notes: NoteWithRef[] }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            notes: props.notes,
            onSaveNew,
            chapterDraftsReady: true,
            chapterNotesReady: true,
          }),
        ),
      {
        initialProps: {
          drafts: [waiting],
          notes: [] as NoteWithRef[],
        },
      },
    );

    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [{ ...waiting, verseRef: rangedRef, onlyOnDevice: true }],
      notes: [
        makeNote({ noteId: "n-done-range" as Id<"notes">, content: "shared" }),
      ],
    });

    expect(result.current.drafting).toBe(false);
    expect(result.current.open).toBe(true);
    expect(onSaveNew).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(waiting.clientKey)).toBe(true);
    expect(readLocalDraft(USER, waiting.clientKey)).toBeNull();
  });

  it("keeps the editor as a draft on remote Done when this device typed", () => {
    const waiting = chapterDraft({ text: "shared" });
    writeLocalDraft(USER, {
      clientKey: waiting.clientKey,
      body: createPlainTextNoteBody("typed on B"),
      tags: [],
      verseRef: waiting.verseRef,
      updatedAt: 20,
      synced: false,
    });
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; notes: NoteWithRef[] }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            notes: props.notes,
            onSaveNew,
            chapterDraftsReady: true,
            chapterNotesReady: true,
          }),
        ),
      {
        initialProps: {
          drafts: [waiting],
          notes: [] as NoteWithRef[],
        },
      },
    );

    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [],
      notes: [makeNote({ noteId: "n-done" as Id<"notes">, content: "shared" })],
    });

    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftSnapshot?.body).toBe("shared");
    expect(onSaveNew).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(waiting.clientKey)).toBe(false);
    expect(readLocalDraft(USER, waiting.clientKey)?.synced).toBe(false);
  });

  it("keeps the editor as a draft on remote Done when this device typed and the copy already synced", () => {
    const waiting = chapterDraft({ text: "shared" });
    const typed = chapterDraft({ text: "Btyped", updatedAt: 20 });
    writeLocalDraft(USER, {
      clientKey: waiting.clientKey,
      body: createPlainTextNoteBody("Btyped"),
      tags: [],
      verseRef: waiting.verseRef,
      updatedAt: 20,
      synced: true,
    });
    const onSaveNew = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      (props: { drafts: PersistableDraft[]; notes: NoteWithRef[] }) =>
        useChapterNotesPanel(
          panelOptions({
            chapterDrafts: props.drafts,
            notes: props.notes,
            onSaveNew,
            chapterDraftsReady: true,
            chapterNotesReady: true,
          }),
        ),
      {
        initialProps: {
          drafts: [waiting],
          notes: [] as NoteWithRef[],
        },
      },
    );

    expect(result.current.drafting).toBe(true);

    rerender({
      drafts: [typed],
      notes: [
        makeNote({ noteId: "n-done-sync" as Id<"notes">, content: "shared" }),
      ],
    });

    expect(result.current.drafting).toBe(true);
    expect(result.current.newDraftSnapshot?.body).toBe("shared");
    expect(onSaveNew).not.toHaveBeenCalled();
    expect(takeDiscardOnUnmount(waiting.clientKey)).toBe(false);
    expect(readLocalDraft(USER, waiting.clientKey)?.synced).toBe(true);
    expect(readLocalDraft(USER, waiting.clientKey)?.body).toEqual(
      createPlainTextNoteBody("Btyped"),
    );
  });

  it("does not create an edit slot until Edit is clicked (F21)", () => {
    const saved = makeNote({
      noteId: "n-saved" as Id<"notes">,
      content: "unchanged",
    });
    const { result } = renderHook(() =>
      useChapterNotesPanel(
        panelOptions({
          notes: [saved],
          chapterDrafts: [],
        }),
      ),
    );

    act(() => {
      result.current.handleHeaderToggle();
    });
    expect(result.current.editingId).toBeNull();
    expect(result.current.drafting).toBe(false);

    act(() => {
      result.current.startEdit(saved.noteId);
    });
    expect(result.current.editingId).toBe(saved.noteId);

    act(() => {
      result.current.cancelEdit();
    });
    expect(result.current.editingId).toBeNull();
    expect(result.current.drafting).toBe(false);
  });

  it("stays unsaved while the new note has text, whatever an edit reports", () => {
    const { result } = renderHook(() => useChapterNotesPanel(panelOptions()));

    act(() => {
      result.current.setNewDraftDirty(true);
      result.current.setEditDirty(false);
    });
    expect(result.current.dirty).toBe(true);

    act(() => result.current.cancelEdit());
    expect(result.current.dirty).toBe(true);

    act(() => result.current.cancelDraft());
    expect(result.current.dirty).toBe(false);
  });

  it("names the note whose delete failed, until it is tried again", async () => {
    const saved = makeNote({ noteId: "n1" as Id<"notes">, content: "A" });
    const onDelete = vi
      .fn<(noteId: Id<"notes">) => Promise<void>>()
      .mockRejectedValueOnce(new Error("server error"))
      .mockResolvedValue(undefined);
    const { result } = renderHook(() =>
      useChapterNotesPanel(panelOptions({ notes: [saved], onDelete })),
    );

    await act(() => result.current.deleteNote(saved.noteId));
    expect(result.current.failedDeleteId).toBe(saved.noteId);

    await act(() => result.current.deleteNote(saved.noteId));
    expect(result.current.failedDeleteId).toBeNull();
  });
});
