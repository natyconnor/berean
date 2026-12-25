import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushOpenNoteDrafts } from "@/lib/note-draft-flush";
import {
  createPlainTextNoteBody,
  type NoteBody,
} from "@/lib/note-inline-content";
import {
  NOTE_DRAFT_ACK_MS,
  NOTE_DRAFT_IDLE_MS,
  NOTE_DRAFT_SAVE_ERROR,
  clearLocalDraft,
  newDraftClientKey,
  readLocalDraft,
  markDraftForDiscard,
  resolveDraftForOpen,
  writeLocalDraft,
} from "@/lib/note-draft";
import {
  checkedNow,
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";
import { convexMock, LOADING } from "@/test/convex-mock";
import { signedInUser } from "@/test/fixtures";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useNoteDraftAutosave } from "./use-note-draft-autosave";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

type DraftId = Id<"noteDrafts">;

const USER = "user_1";

const upsertDraft = convexMock.mutation(api.noteDrafts.upsert);
const removeDraft = convexMock.mutation(api.noteDrafts.remove);

const clientKey = newDraftClientKey("John", 1, "new:1:1");
const verseRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

describe("useNoteDraftAutosave", () => {
  beforeEach(() => {
    convexMock.query(api.users.getMe).mockReturnValue(signedInUser(USER));
    upsertDraft.mockResolvedValue("draft_1" as DraftId);
    removeDraft.mockResolvedValue(null);
    clearLocalDraft(USER, clientKey);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetServerClockForTests();
    clearLocalDraft(USER, clientKey);
    localStorage.removeItem(`berean:note-draft-deleted:${USER}:${clientKey}`);
  });

  it("debounces heavy typing into one save and restores after reload via local copy", async () => {
    const { rerender, unmount } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "h" },
    );

    rerender("he");
    rerender("hel");
    rerender("hello");
    expect(upsertDraft).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(upsertDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        body: createPlainTextNoteBody("hello"),
      }),
    );
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);

    unmount();
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("hello"),
    );
  });

  it("does not save an empty new editor or a saved note until something changes", async () => {
    renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey,
        body: createPlainTextNoteBody(""),
        tags: ["grace"],
        verseRef,
      }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).not.toHaveBeenCalled();

    const saved = {
      body: createPlainTextNoteBody("saved"),
      content: "saved",
      tags: ["grace"],
      verseRef,
    };
    renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey: "edit/note_1",
        noteId: "note_1" as never,
        body: createPlainTextNoteBody("saved"),
        tags: ["grace"],
        verseRef,
        savedNote: saved,
      }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).not.toHaveBeenCalled();
  });

  it("retries a failed save and surfaces the network error until it works", async () => {
    upsertDraft
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce("draft_1" as DraftId);

    const { result, rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("still here");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(result.current.saveFailed).toBe(true);
    expect(NOTE_DRAFT_SAVE_ERROR).toContain("network");
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(2);
    expect(result.current.saveFailed).toBe(false);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);
  });

  it("does not mark the local copy synced when a write is rejected", async () => {
    upsertDraft.mockRejectedValue(new Error("Note not found or access denied"));
    const { result, rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("keep this");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(result.current.saveFailed).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("keep this"),
    );
    expect(upsertDraft.mock.calls[0]?.[0]).not.toHaveProperty("editedAt");
  });

  it("deletes the draft after the text is cleared", async () => {
    const { rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: ["grace"],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("typed");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalled();

    rerender("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(removeDraft).toHaveBeenCalledWith({ clientKey });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
  });

  it("deletes the Convex row and local key when discardOnUnmount runs", async () => {
    const { result, rerender, unmount } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("keep this");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalled();
    expect(readLocalDraft(USER, clientKey)).toBeTruthy();

    act(() => {
      result.current.discardOnUnmount();
    });
    unmount();
    expect(removeDraft).toHaveBeenCalledWith({ clientKey });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
  });

  it("does not rewrite the local copy when a late upsert ack follows Delete", async () => {
    let resolveUpsert: ((id: DraftId) => void) | undefined;
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );

    const { result, rerender, unmount } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("Offline delete base X");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledOnce();
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    act(() => {
      result.current.discardOnUnmount();
    });
    unmount();
    expect(readLocalDraft(USER, clientKey)).toBeNull();

    await act(async () => {
      resolveUpsert?.("draft_1" as DraftId);
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
    expect(removeDraft).toHaveBeenCalled();
  });

  it("deletes the draft when it is marked for discard before unmount", async () => {
    const { rerender, unmount } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("typed");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    markDraftForDiscard(clientKey, USER);
    unmount();
    expect(removeDraft).toHaveBeenCalledWith({ clientKey });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
  });

  it("shows the error when disconnected and the write is never rejected", async () => {
    let resolveUpsert: ((id: DraftId) => void) | undefined;
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    convexMock.setConnected(false);

    const { result, rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("still here");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalled();
    expect(result.current.saveFailed).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    await act(async () => {
      resolveUpsert?.("draft_1" as DraftId);
      await Promise.resolve();
    });
    expect(result.current.saveFailed).toBe(false);
  });

  it("shows the error when a hanging write is not acknowledged", async () => {
    upsertDraft.mockImplementation(() => new Promise(() => undefined));

    const { result, rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("still here");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(result.current.saveFailed).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_ACK_MS);
    });
    expect(result.current.saveFailed).toBe(true);
  });

  it("sends one upsert for a typing burst; connected ticks do not send more", async () => {
    let resolveUpsert: ((id: DraftId) => void) | undefined;
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );

    const { rerender, result } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "h" },
    );
    rerender("he");
    rerender("hel");
    rerender("hello");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    act(() => {
      convexMock.setConnected(true);
      convexMock.setConnected(true);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    await act(async () => {
      resolveUpsert?.("draft_1" as DraftId);
      await Promise.resolve();
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    await act(async () => {
      convexMock.setConnected(true);
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);
  });

  it("syncs an unsynced local copy when the editor remounts without typing", async () => {
    writeLocalDraft(USER, {
      clientKey,
      body: createPlainTextNoteBody("typed then left"),
      tags: [],
      verseRef,
      updatedAt: 1,
      synced: false,
    });
    renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey,
        body: createPlainTextNoteBody("typed then left"),
        tags: [],
        verseRef,
      }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(upsertDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        body: createPlainTextNoteBody("typed then left"),
      }),
    );
  });

  it("does not upsert when device A opens a draft, stays idle, then reloads B's newer text", async () => {
    const { unmount } = renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey,
        body: createPlainTextNoteBody("BASETEXT"),
        tags: [],
        verseRef,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
      window.dispatchEvent(new Event("pagehide"));
    });
    unmount();
    expect(upsertDraft).not.toHaveBeenCalled();
    expect(readLocalDraft(USER, clientKey)).toBeNull();

    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey,
      server: {
        clientKey,
        body: createPlainTextNoteBody("NEWERTEXT"),
        content: "NEWERTEXT",
        tags: [],
        verseRef,
        updatedAt: 42,
      },
    });
    expect(resolved?.content).toBe("NEWERTEXT");
  });

  it("does not upsert when an idle second tab leaves and reloads the first tab's save", async () => {
    writeLocalDraft(USER, {
      clientKey,
      body: createPlainTextNoteBody("TABBASE"),
      tags: [],
      verseRef,
      updatedAt: Date.now() + 10_000,
      synced: true,
    });
    const { unmount } = renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey,
        body: createPlainTextNoteBody("TABBASE"),
        tags: [],
        verseRef,
      }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    unmount();
    expect(upsertDraft).not.toHaveBeenCalled();

    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey,
      server: {
        clientKey,
        body: createPlainTextNoteBody("TAB1NEWER"),
        content: "TAB1NEWER",
        tags: [],
        verseRef,
        updatedAt: 2,
      },
    });
    expect(resolved?.content).toBe("TAB1NEWER");
  });

  it("after reconnect, a second offline burst reaches the server before the local copy is marked synced", async () => {
    const resolvers: Array<(id: DraftId) => void> = [];
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const { result, rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );

    rerender("Base text F15BASE");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvers.shift()?.("draft_1" as DraftId);
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);

    act(() => convexMock.setConnected(false));

    rerender("Base text F15BASE OFF1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(2);
    expect(result.current.saveFailed).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    rerender("Base text F15BASE OFF1 OFF2");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(2);

    act(() => convexMock.setConnected(true));

    await act(async () => {
      resolvers.shift()?.("draft_1" as DraftId);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(upsertDraft).toHaveBeenCalledTimes(3);
    expect(upsertDraft).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
      }),
    );
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
    );

    await act(async () => {
      resolvers.shift()?.("draft_1" as DraftId);
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
    );
    expect(result.current.saveFailed).toBe(false);
  });

  it("persists a range-only change through the same debounce as typing", async () => {
    const { rerender } = renderHook(
      (props: { body: string; verseRef: typeof verseRef }) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(props.body),
          tags: [],
          verseRef: props.verseRef,
        }),
      { initialProps: { body: "", verseRef } },
    );
    rerender({ body: "Range draft text", verseRef });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(1);
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(1);

    rerender({
      body: "Range draft text",
      verseRef: { ...verseRef, endVerse: 3 },
    });
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(3);
    expect(upsertDraft).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft).toHaveBeenCalledTimes(2);
    expect(upsertDraft.mock.calls.at(-1)?.[0]).toMatchObject({
      verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 3 },
    });
  });

  it("persists a range change when the editor remounts without typing", async () => {
    const { rerender, unmount } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("Range draft text");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);
    unmount();

    renderHook(() =>
      useNoteDraftAutosave({
        enabled: true,
        clientKey,
        body: createPlainTextNoteBody("Range draft text"),
        tags: [],
        verseRef: { ...verseRef, endVerse: 3 },
      }),
    );
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(3);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertDraft.mock.calls.at(-1)?.[0]).toMatchObject({
      verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 3 },
    });
  });

  it("stamps upserts and local copies with the checked clock", async () => {
    setServerClockGap(-86_400_000);
    const { rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "" },
    );
    rerender("checked stamp");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    const sentAt = upsertDraft.mock.calls[0]?.[0].clientUpdatedAt;
    expect(sentAt).toBe(checkedNow());
    expect(sentAt).not.toBe(Date.now());
    expect(readLocalDraft(USER, clientKey)?.updatedAt).toBe(
      checkedNow() - NOTE_DRAFT_IDLE_MS,
    );
  });
});

type AutosaveArgs = Parameters<typeof useNoteDraftAutosave>[0];
type Edit = Partial<Omit<AutosaveArgs, "body">> & { text?: string };

const OTHER_KEY = newDraftClientKey("John", 1, "new:2:2");
const NOTE_ID = "note_1" as Id<"notes">;

const bodyOf = createPlainTextNoteBody;

describe("useNoteDraftAutosave guarantees", () => {
  beforeEach(() => {
    localStorage.clear();
    convexMock.query(api.users.getMe).mockReturnValue(signedInUser(USER));
    upsertDraft.mockResolvedValue("draft_1" as DraftId);
    removeDraft.mockResolvedValue(null);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  /** An open editor. `edit` changes only what it names, as the reader would. */
  function openEditor(initial: Edit = {}) {
    const toArgs = ({ text = "", ...rest }: Edit): AutosaveArgs => ({
      enabled: true,
      clientKey,
      tags: [],
      verseRef,
      body: bodyOf(text),
      ...rest,
    });
    let current = initial;
    const { result, rerender, unmount } = renderHook(
      (edit: Edit) => useNoteDraftAutosave(toArgs(edit)),
      { initialProps: initial },
    );
    return {
      result,
      edit(change: Edit) {
        current = { ...current, ...change };
        rerender(current);
      },
      close: unmount,
    };
  }

  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const settle = () => wait(0);

  /** Upserts stay unanswered until the test answers them, oldest first. */
  function holdSaves() {
    const pending: Array<{
      resolve: (id: DraftId) => void;
      reject: (error: Error) => void;
    }> = [];
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    return {
      succeed: async () => {
        pending.shift()?.resolve("draft_1" as DraftId);
        await settle();
      },
      fail: async () => {
        pending.shift()?.reject(new Error("network"));
        await settle();
      },
    };
  }

  const savedBodies = () => upsertDraft.mock.calls.map(([sent]) => sent.body);
  const localDraft = (key = clientKey) => readLocalDraft(USER, key);

  describe("waiting for a pause in typing", () => {
    it("starts the wait again on every change", async () => {
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS - 1);
      editor.edit({ text: "ab" });
      await wait(NOTE_DRAFT_IDLE_MS - 1);
      expect(upsertDraft).not.toHaveBeenCalled();

      await wait(1);
      expect(savedBodies()).toEqual([bodyOf("ab")]);
    });

    it("keeps every change on this device at once, before any save", () => {
      const editor = openEditor();
      editor.edit({ text: "a", tags: ["grace"] });

      expect(upsertDraft).not.toHaveBeenCalled();
      expect(localDraft()).toMatchObject({
        body: bodyOf("a"),
        tags: ["grace"],
        synced: false,
      });
      expect(editor.result.current.hasUnsavedDraft()).toBe(true);
    });

    it("saves nothing when autosave is off", async () => {
      const editor = openEditor({ enabled: false });
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      editor.close();
      await settle();

      expect(upsertDraft).not.toHaveBeenCalled();
      expect(localDraft()).toBeNull();
    });
  });

  describe("save order", () => {
    it("sends one save at a time, then one more with the latest text", async () => {
      const saves = holdSaves();
      const onDraftSaveSuccess = vi.fn();
      const editor = openEditor({ onDraftSaveSuccess });
      editor.edit({ text: "one" });
      await wait(NOTE_DRAFT_IDLE_MS);
      editor.edit({ text: "two" });
      await wait(NOTE_DRAFT_IDLE_MS);
      editor.edit({ text: "three" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(savedBodies()).toEqual([bodyOf("one")]);

      await saves.succeed();
      expect(savedBodies()).toEqual([bodyOf("one"), bodyOf("three")]);
      expect(localDraft()?.synced).toBe(false);
      expect(editor.result.current.hasUnsavedDraft()).toBe(true);
      expect(onDraftSaveSuccess).not.toHaveBeenCalled();

      await saves.succeed();
      await wait(60_000);
      expect(upsertDraft).toHaveBeenCalledTimes(2);
      expect(localDraft()).toMatchObject({
        body: bodyOf("three"),
        synced: true,
      });
      expect(editor.result.current.hasUnsavedDraft()).toBe(false);
      expect(onDraftSaveSuccess).toHaveBeenCalledTimes(1);
    });
  });

  describe("retry", () => {
    it("waits 2, 4, 8, then 15 seconds, and starts over after a save works", async () => {
      upsertDraft.mockRejectedValue(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft).toHaveBeenCalledTimes(1);

      let sent = 1;
      for (const delay of [2000, 4000, 8000, 15_000, 15_000]) {
        await wait(delay - 1);
        expect(upsertDraft).toHaveBeenCalledTimes(sent);
        await wait(1);
        sent += 1;
        expect(upsertDraft).toHaveBeenCalledTimes(sent);
      }

      upsertDraft.mockResolvedValueOnce("draft_1" as DraftId);
      await wait(15_000);
      expect(editor.result.current.saveFailed).toBe(false);

      editor.edit({ text: "ab" });
      await wait(NOTE_DRAFT_IDLE_MS);
      upsertDraft.mockClear();
      await wait(2000);
      expect(upsertDraft).toHaveBeenCalledTimes(1);
    });

    it("sends the latest text, not the text that failed", async () => {
      upsertDraft.mockRejectedValueOnce(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "first" });
      await wait(NOTE_DRAFT_IDLE_MS);
      await wait(1000);
      editor.edit({ text: "second" });
      await wait(1000);

      expect(savedBodies()).toEqual([bodyOf("first"), bodyOf("second")]);
      expect(localDraft()?.synced).toBe(true);
    });

    it("doesn't send a slow save twice, and clears the error when it lands", async () => {
      const saves = holdSaves();
      const editor = openEditor();
      editor.edit({ text: "slow" });
      await wait(NOTE_DRAFT_IDLE_MS + NOTE_DRAFT_ACK_MS);
      expect(editor.result.current.saveFailed).toBe(true);

      window.dispatchEvent(new Event("online"));
      await wait(60_000);
      await saves.succeed();
      await wait(60_000);
      expect(upsertDraft).toHaveBeenCalledTimes(1);
      expect(editor.result.current.saveFailed).toBe(false);
      expect(localDraft()?.synced).toBe(true);
    });
  });

  describe("offline", () => {
    it.each([
      [
        "the connection comes back",
        () => {
          convexMock.setConnected(false);
          convexMock.setConnected(true);
        },
      ],
      [
        "the browser is online again",
        () => window.dispatchEvent(new Event("online")),
      ],
    ])("retries a failed save as soon as %s", async (_name, reconnect) => {
      upsertDraft.mockRejectedValueOnce(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(editor.result.current.saveFailed).toBe(true);

      act(reconnect);
      await settle();
      expect(upsertDraft).toHaveBeenCalledTimes(2);
      expect(editor.result.current.saveFailed).toBe(false);
    });

    it("shows the error as soon as the connection drops during a save", async () => {
      const saves = holdSaves();
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(editor.result.current.saveFailed).toBe(false);

      act(() => convexMock.setConnected(false));
      expect(editor.result.current.saveFailed).toBe(true);

      // Convex sends the held save itself once it reconnects.
      act(() => convexMock.setConnected(true));
      await settle();
      expect(upsertDraft).toHaveBeenCalledTimes(1);
      await saves.succeed();
      expect(editor.result.current.saveFailed).toBe(false);
      expect(upsertDraft).toHaveBeenCalledTimes(1);
    });

    it("saves nothing on reconnect when nothing failed", async () => {
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      act(() => {
        convexMock.setConnected(false);
        convexMock.setConnected(true);
        window.dispatchEvent(new Event("online"));
      });
      await settle();
      expect(upsertDraft).toHaveBeenCalledTimes(1);
    });
  });

  describe("flush", () => {
    it("saves without waiting for the pause, and reports it worked", async () => {
      const editor = openEditor();
      editor.edit({ text: "done now" });

      await act(async () => {
        await expect(editor.result.current.flush()).resolves.toBe(true);
      });
      expect(savedBodies()).toEqual([bodyOf("done now")]);
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft).toHaveBeenCalledTimes(1);
    });

    it("reports a failed save", async () => {
      upsertDraft.mockRejectedValue(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "a" });
      await act(async () => {
        await expect(editor.result.current.flush()).resolves.toBe(false);
      });
    });

    it("reports a failure once a hanging save takes too long", async () => {
      holdSaves();
      const editor = openEditor();
      editor.edit({ text: "a" });
      const finished = vi.fn();
      void editor.result.current.flush().then(finished);

      await wait(NOTE_DRAFT_ACK_MS - 1);
      expect(finished).not.toHaveBeenCalled();
      await wait(1);
      expect(finished.mock.calls).toEqual([[false]]);
    });

    it("has nothing to do when everything is saved", async () => {
      const editor = openEditor();
      await act(async () => {
        await expect(editor.result.current.flush()).resolves.toBe(true);
      });
      expect(upsertDraft).not.toHaveBeenCalled();
    });
  });

  describe("leaving the page or the app", () => {
    it.each([
      ["the page goes away", () => window.dispatchEvent(new Event("pagehide"))],
      [
        "the page is hidden",
        () => {
          const hidden = vi
            .spyOn(document, "visibilityState", "get")
            .mockReturnValue("hidden");
          document.dispatchEvent(new Event("visibilitychange"));
          hidden.mockRestore();
        },
      ],
    ])("saves at once when %s", async (_name, leave) => {
      const editor = openEditor();
      act(() => leave());
      await settle();
      expect(upsertDraft).not.toHaveBeenCalled();

      editor.edit({ text: "a" });
      act(() => leave());
      await settle();
      expect(savedBodies()).toEqual([bodyOf("a")]);
    });

    it("makes the desktop app's quit wait for open editors only", async () => {
      const saves = holdSaves();
      const editor = openEditor();
      editor.edit({ text: "a" });
      const flushed = vi.fn();
      void flushOpenNoteDrafts().then(flushed);
      await settle();
      expect(savedBodies()).toEqual([bodyOf("a")]);
      expect(flushed).not.toHaveBeenCalled();
      await saves.succeed();
      expect(flushed).toHaveBeenCalledTimes(1);

      editor.close();
      await flushOpenNoteDrafts();
      expect(upsertDraft).toHaveBeenCalledTimes(1);
    });
  });

  describe("closing the editor", () => {
    it("saves text typed just before", async () => {
      const editor = openEditor();
      editor.edit({ text: "last words" });
      editor.close();
      await settle();
      expect(savedBodies()).toEqual([bodyOf("last words")]);
      expect(localDraft()?.synced).toBe(true);
    });

    it("saves text typed during a save, after that save", async () => {
      const saves = holdSaves();
      const editor = openEditor();
      editor.edit({ text: "one" });
      await wait(NOTE_DRAFT_IDLE_MS);
      editor.edit({ text: "one two" });
      editor.close();
      await settle();
      expect(savedBodies()).toEqual([bodyOf("one")]);

      await saves.succeed();
      await saves.succeed();
      expect(savedBodies()).toEqual([bodyOf("one"), bodyOf("one two")]);
      expect(localDraft()).toMatchObject({
        body: bodyOf("one two"),
        synced: true,
      });
    });

    it("tries a failed save again, and keeps trying after it is gone", async () => {
      upsertDraft.mockRejectedValue(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      editor.close();
      await settle();
      expect(upsertDraft).toHaveBeenCalledTimes(2);
      expect(localDraft()?.synced).toBe(false);

      upsertDraft.mockResolvedValue("draft_1" as DraftId);
      await wait(4000);
      expect(upsertDraft).toHaveBeenCalledTimes(3);
      expect(localDraft()).toMatchObject({ body: bodyOf("a"), synced: true });
    });

    it("doesn't bring back a deleted draft when its save then fails", async () => {
      const saves = holdSaves();
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      act(() => editor.result.current.discardOnUnmount());
      editor.close();
      await saves.fail();
      await wait(60_000);

      expect(upsertDraft).toHaveBeenCalledTimes(1);
      expect(removeDraft).toHaveBeenLastCalledWith({ clientKey });
      expect(localDraft()).toBeNull();
    });

    it("stops retrying a draft that is deleted", async () => {
      upsertDraft.mockRejectedValue(new Error("network"));
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      act(() => editor.result.current.discardOnUnmount());
      editor.close();
      await wait(60_000);

      expect(upsertDraft).toHaveBeenCalledTimes(1);
      expect(removeDraft).toHaveBeenCalledWith({ clientKey });
    });
  });

  describe("switching notes", () => {
    it("saves each note under its own key when one editor closes as another opens", async () => {
      const first = openEditor();
      first.edit({ text: "first note" });
      first.close();
      const second = openEditor({ clientKey: OTHER_KEY });
      second.edit({ text: "second note", clientKey: OTHER_KEY });
      await wait(NOTE_DRAFT_IDLE_MS);

      expect(
        upsertDraft.mock.calls.map(([sent]) => [sent.clientKey, sent.body]),
      ).toEqual([
        [clientKey, bodyOf("first note")],
        [OTHER_KEY, bodyOf("second note")],
      ]);
    });

    it("keeps unsaved text on this device when one editor changes note", async () => {
      const editor = openEditor();
      editor.edit({ text: "unsaved" });
      editor.edit({ clientKey: OTHER_KEY, text: "another note" });
      await wait(NOTE_DRAFT_IDLE_MS);

      // Untouched, so the second note isn't saved. The first is sent when it
      // is next opened, because its copy here isn't synced.
      expect(upsertDraft).not.toHaveBeenCalled();
      expect(localDraft()).toMatchObject({
        body: bodyOf("unsaved"),
        synced: false,
      });
      expect(localDraft(OTHER_KEY)).toBeNull();
    });

    it("sends the note's id once the draft has one", async () => {
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft.mock.calls[0]?.[0]).not.toHaveProperty("noteId");

      editor.edit({ noteId: NOTE_ID });
      expect(localDraft()).toMatchObject({ noteId: NOTE_ID, synced: false });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft).toHaveBeenCalledTimes(2);
      expect(upsertDraft.mock.calls[1]?.[0]).toMatchObject({
        clientKey,
        noteId: NOTE_ID,
        body: bodyOf("a"),
      });
    });
  });

  describe("what is saved", () => {
    it("keeps @ links in the body when only the verse range changes", async () => {
      const linked: NoteBody = {
        version: 1,
        segments: [
          { type: "text", text: "see " },
          {
            type: "verseRef",
            label: "John 3:16",
            ref: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
          },
        ],
      };
      const { rerender } = renderHook(
        (props: { body: NoteBody; endVerse: number }) =>
          useNoteDraftAutosave({
            enabled: true,
            clientKey,
            body: props.body,
            tags: [],
            verseRef: { ...verseRef, endVerse: props.endVerse },
          }),
        { initialProps: { body: bodyOf(""), endVerse: 1 } },
      );
      rerender({ body: linked, endVerse: 1 });
      await wait(NOTE_DRAFT_IDLE_MS);
      rerender({ body: linked, endVerse: 3 });
      expect(localDraft()).toMatchObject({
        body: linked,
        verseRef: { endVerse: 3 },
      });

      await wait(NOTE_DRAFT_IDLE_MS);
      expect(savedBodies()).toEqual([linked, linked]);
      expect(upsertDraft.mock.calls[1]?.[0].verseRef.endVerse).toBe(3);
    });

    it("saves a chapter note as one", async () => {
      const editor = openEditor({
        verseRef: { ...verseRef, scope: "chapter" },
      });
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft.mock.calls[0]?.[0].verseRef).toEqual({
        ...verseRef,
        scope: "chapter",
      });
    });

    it("still saves while the signed-in user is loading", async () => {
      convexMock.query(api.users.getMe).mockReturnValue(LOADING);
      const editor = openEditor();
      editor.edit({ text: "early" });
      expect(localDraft()).toBeNull();

      convexMock.query(api.users.getMe).mockReturnValue(signedInUser(USER));
      editor.edit({});
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(savedBodies()).toEqual([bodyOf("early")]);
      expect(localDraft()).toMatchObject({
        body: bodyOf("early"),
        synced: true,
      });
    });
  });

  describe("removing a draft", () => {
    const savedNote = {
      body: bodyOf("saved"),
      content: "saved",
      tags: [],
      verseRef,
    };

    it.each([
      ["goes back to the saved text", "saved"],
      ["loses all its text", ""],
    ])("deletes an edit draft that %s", async (_name, text) => {
      const editor = openEditor({ text: "saved", savedNote, noteId: NOTE_ID });
      editor.edit({ text: "changed" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(savedBodies()).toEqual([bodyOf("changed")]);

      editor.edit({ text });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(upsertDraft).toHaveBeenCalledTimes(1);
      expect(removeDraft.mock.calls).toEqual([[{ clientKey }]]);
      expect(localDraft()).toBeNull();
      expect(editor.result.current.hasUnsavedDraft()).toBe(false);
    });

    it("shows the error when a delete fails, and tries again on reconnect", async () => {
      const editor = openEditor();
      editor.edit({ text: "a" });
      await wait(NOTE_DRAFT_IDLE_MS);
      removeDraft.mockRejectedValueOnce(new Error("network"));
      editor.edit({ text: "" });
      await wait(NOTE_DRAFT_IDLE_MS);
      expect(editor.result.current.saveFailed).toBe(true);
      expect(editor.result.current.hasUnsavedDraft()).toBe(true);

      act(() => {
        convexMock.setConnected(false);
        convexMock.setConnected(true);
      });
      await settle();
      expect(removeDraft).toHaveBeenCalledTimes(2);
      expect(editor.result.current.saveFailed).toBe(false);
    });
  });
});
