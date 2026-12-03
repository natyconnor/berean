import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import { nudgeVerseRange } from "@/lib/verse-range-nudge";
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
import { useNoteDraftAutosave } from "./use-note-draft-autosave";

const USER = "user_1";

const upsertMock = vi.fn();
const removeMock = vi.fn();
const connection = { isWebSocketConnected: true };
const connectionListeners = new Set<
  (state: { isWebSocketConnected: boolean }) => void
>();

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: () => ({ id: "user_1" }),
}));

vi.mock("convex/react", () => ({
  useMutation: (reference: string) => {
    if (reference === "api.noteDrafts.upsert") return upsertMock;
    if (reference === "api.noteDrafts.remove") return removeMock;
    throw new Error(reference);
  },
  useConvex: () => ({
    connectionState: () => connection,
    subscribeToConnectionState: (
      callback: (state: { isWebSocketConnected: boolean }) => void,
    ) => {
      connectionListeners.add(callback);
      return () => {
        connectionListeners.delete(callback);
      };
    },
  }),
}));

vi.mock("../../convex/_generated/api", () => ({
  api: {
    noteDrafts: {
      upsert: "api.noteDrafts.upsert",
      remove: "api.noteDrafts.remove",
    },
    users: {
      getMe: "api.users.getMe",
    },
  },
}));

const clientKey = newDraftClientKey("John", 1, "new:1:1");
const verseRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

describe("useNoteDraftAutosave", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    removeMock.mockReset();
    upsertMock.mockResolvedValue("draft_1");
    removeMock.mockResolvedValue(null);
    connection.isWebSocketConnected = true;
    connectionListeners.clear();
    clearLocalDraft(USER, clientKey);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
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
    expect(upsertMock).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledWith(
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
    expect(upsertMock).not.toHaveBeenCalled();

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
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("retries a failed save and surfaces the network error until it works", async () => {
    upsertMock
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce("draft_1");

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
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(result.current.saveFailed).toBe(false);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);
  });

  it("does not mark the local copy synced when a write is rejected", async () => {
    upsertMock.mockRejectedValue(new Error("Note not found or access denied"));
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
    expect(upsertMock.mock.calls[0]?.[0]).not.toHaveProperty("editedAt");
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
    expect(upsertMock).toHaveBeenCalled();

    rerender("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(removeMock).toHaveBeenCalledWith({ clientKey });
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
    expect(upsertMock).toHaveBeenCalled();
    expect(readLocalDraft(USER, clientKey)).toBeTruthy();

    act(() => {
      result.current.discardOnUnmount();
    });
    unmount();
    expect(removeMock).toHaveBeenCalledWith({ clientKey });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
  });

  it("does not rewrite the local copy when a late upsert ack follows Delete", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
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
    expect(upsertMock).toHaveBeenCalledOnce();
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    act(() => {
      result.current.discardOnUnmount();
    });
    unmount();
    expect(readLocalDraft(USER, clientKey)).toBeNull();

    await act(async () => {
      resolveUpsert?.("draft_1");
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
    expect(removeMock).toHaveBeenCalled();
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
    expect(removeMock).toHaveBeenCalledWith({ clientKey });
    expect(readLocalDraft(USER, clientKey)).toBeNull();
  });

  it("shows the error when disconnected and the write is never rejected", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    connection.isWebSocketConnected = false;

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
    expect(upsertMock).toHaveBeenCalled();
    expect(result.current.saveFailed).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    await act(async () => {
      resolveUpsert?.("draft_1");
      await Promise.resolve();
    });
    expect(result.current.saveFailed).toBe(false);
  });

  it("shows the error when a hanging write is not acknowledged", async () => {
    upsertMock.mockImplementation(() => new Promise(() => undefined));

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
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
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
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    act(() => {
      for (const callback of connectionListeners) {
        callback({ isWebSocketConnected: true });
        callback({ isWebSocketConnected: true });
      }
    });
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    await act(async () => {
      resolveUpsert?.("draft_1");
      await Promise.resolve();
    });
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(result.current.saveFailed).toBe(false);

    await act(async () => {
      for (const callback of connectionListeners) {
        callback({ isWebSocketConnected: true });
      }
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(upsertMock).toHaveBeenCalledTimes(1);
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
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledWith(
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
    expect(upsertMock).not.toHaveBeenCalled();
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
    expect(upsertMock).not.toHaveBeenCalled();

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
    const resolvers: Array<(id: string) => void> = [];
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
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
    expect(upsertMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvers.shift()?.("draft_1");
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);

    connection.isWebSocketConnected = false;
    act(() => {
      for (const callback of connectionListeners) {
        callback({ isWebSocketConnected: false });
      }
    });

    rerender("Base text F15BASE OFF1");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(result.current.saveFailed).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    rerender("Base text F15BASE OFF1 OFF2");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenCalledTimes(2);

    connection.isWebSocketConnected = true;
    act(() => {
      for (const callback of connectionListeners) {
        callback({ isWebSocketConnected: true });
      }
    });

    await act(async () => {
      resolvers.shift()?.("draft_1");
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(upsertMock).toHaveBeenCalledTimes(3);
    expect(upsertMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
      }),
    );
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
    );

    await act(async () => {
      resolvers.shift()?.("draft_1");
      await Promise.resolve();
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(true);
    expect(readLocalDraft(USER, clientKey)?.body).toEqual(
      createPlainTextNoteBody("Base text F15BASE OFF1 OFF2"),
    );
    expect(result.current.saveFailed).toBe(false);
  });

  it("does not let a later remote payload overwrite in-memory args", async () => {
    const { rerender } = renderHook(
      (body: string) =>
        useNoteDraftAutosave({
          enabled: true,
          clientKey,
          body: createPlainTextNoteBody(body),
          tags: [],
          verseRef,
        }),
      { initialProps: "mine" },
    );
    rerender("mine, still typing");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        body: createPlainTextNoteBody("mine, still typing"),
      }),
    );
  });

  it("saves an Add next verse range change without typing afterwards", async () => {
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
    rerender({ body: "Add next verse draft", verseRef });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(1);

    const grown = nudgeVerseRange(verseRef, "end", "grow");
    expect(grown?.endVerse).toBe(2);
    rerender({
      body: "Add next verse draft",
      verseRef: grown ?? verseRef,
    });
    expect(readLocalDraft(USER, clientKey)?.verseRef).toEqual({
      book: "John",
      chapter: 1,
      startVerse: 1,
      endVerse: 2,
    });
    expect(readLocalDraft(USER, clientKey)?.synced).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock.mock.calls.at(-1)?.[0]).toMatchObject({
      verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 2 },
    });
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
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(1);

    rerender({
      body: "Range draft text",
      verseRef: { ...verseRef, endVerse: 3 },
    });
    expect(readLocalDraft(USER, clientKey)?.verseRef.endVerse).toBe(3);
    expect(upsertMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(upsertMock.mock.calls.at(-1)?.[0]).toMatchObject({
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
    expect(upsertMock.mock.calls.at(-1)?.[0]).toMatchObject({
      verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 3 },
    });
  });
});
