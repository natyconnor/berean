import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NOTE_DRAFT_ACK_MS,
  NOTE_DRAFT_IDLE_MS,
  readLocalDraft,
} from "@/lib/note-draft";
import { flushOpenNoteDrafts } from "@/lib/note-draft-flush";
import {
  NoteDraftSaver,
  type NoteDraftBackend,
  type OpenNote,
} from "@/lib/note-draft-saver";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";

/*
 * The saver on its own, without React. `use-note-draft-autosave.test.ts` covers
 * the same promises through the hook the editors use.
 */

const USER = "user_1";
const KEY = "new/John/1/a";
const FIRST_RETRY_MS = 2000;

/** Closes editors a test left open, so "flush all" can't wait on them. */
const closeOpenEditors = new Set<() => void>();

/** A server whose answers the test gives, one save at a time. */
function fakeServer() {
  const answers: Array<{ save: () => void; fail: () => void }> = [];
  const listeners = new Set<
    (state: { isWebSocketConnected: boolean }) => void
  >();
  let connected = true;
  const upsert = vi.fn<NoteDraftBackend["upsert"]>(
    () =>
      new Promise((resolve, reject) => {
        answers.push({
          save: () => resolve(null),
          fail: () => reject(new Error("network")),
        });
      }),
  );
  const remove = vi.fn<NoteDraftBackend["remove"]>(() => Promise.resolve(null));
  const backend: NoteDraftBackend = {
    userId: USER,
    upsert,
    remove,
    connection: {
      connectionState: () => ({ isWebSocketConnected: connected }),
      subscribeToConnectionState: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
  return {
    backend,
    remove,
    listeners,
    sentTexts: () => upsert.mock.calls.map(([draft]) => draft.body),
    /** Answer the oldest save still waiting. */
    answer: async (how: "save" | "fail") => {
      const oldest = answers.shift();
      if (!oldest) throw new Error("No save is waiting for an answer.");
      oldest[how]();
      await vi.advanceTimersByTimeAsync(0);
    },
    setConnected: (next: boolean) => {
      connected = next;
      for (const listener of [...listeners]) {
        listener({ isWebSocketConnected: next });
      }
    },
  };
}

function openEditor(server: ReturnType<typeof fakeServer>, text = "") {
  let note: OpenNote = {
    enabled: true,
    clientKey: KEY,
    body: createPlainTextNoteBody(text),
    tags: [],
    verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 1 },
  };
  const onFailedChange = vi.fn<(failed: boolean) => void>();
  const saver = new NoteDraftSaver(note, server.backend, onFailedChange);
  const open = () => {
    const stop = saver.start();
    const close = () => {
      closeOpenEditors.delete(close);
      stop();
    };
    closeOpenEditors.add(close);
    saver.noteChanged();
    return close;
  };
  return {
    saver,
    onFailedChange,
    close: open(),
    reopen: open,
    type: (next: string) => {
      note = { ...note, body: createPlainTextNoteBody(next) };
      saver.update(note, server.backend);
      saver.noteChanged();
    },
  };
}

const bodies = (...texts: string[]) => texts.map(createPlainTextNoteBody);
const pause = (ms = NOTE_DRAFT_IDLE_MS) => vi.advanceTimersByTimeAsync(ms);

describe("NoteDraftSaver", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    for (const close of [...closeOpenEditors]) close();
    vi.clearAllTimers();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("keeps a change on this device at once and sends it after a pause", async () => {
    const server = fakeServer();
    const editor = openEditor(server);

    editor.type("grace");
    expect(readLocalDraft(USER, KEY)).toMatchObject({
      body: createPlainTextNoteBody("grace"),
      synced: false,
    });
    await pause(NOTE_DRAFT_IDLE_MS - 1);
    expect(server.sentTexts()).toEqual([]);

    await pause(1);
    expect(server.sentTexts()).toEqual(bodies("grace"));
    expect(readLocalDraft(USER, KEY)?.synced).toBe(false);

    await server.answer("save");
    expect(readLocalDraft(USER, KEY)?.synced).toBe(true);
    expect(editor.saver.hasUnsavedDraft()).toBe(false);
  });

  it("holds later changes until the save in flight is answered", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    await pause();
    editor.type("two");
    await pause();
    editor.type("three");
    await pause();
    expect(server.sentTexts()).toEqual(bodies("one"));

    await server.answer("save");
    expect(server.sentTexts()).toEqual(bodies("one", "three"));
    expect(readLocalDraft(USER, KEY)?.synced).toBe(false);

    await server.answer("save");
    expect(server.sentTexts()).toHaveLength(2);
    expect(readLocalDraft(USER, KEY)?.synced).toBe(true);
  });

  it("retries a failed save with the latest text", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    await pause();
    await server.answer("fail");
    expect(editor.onFailedChange).toHaveBeenLastCalledWith(true);

    editor.type("two");
    await pause(FIRST_RETRY_MS);
    expect(server.sentTexts()).toEqual(bodies("one", "two"));

    await server.answer("save");
    expect(editor.onFailedChange).toHaveBeenLastCalledWith(false);
  });

  it("reports an unanswered save without sending it again", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    await pause();
    await pause(NOTE_DRAFT_ACK_MS);
    expect(editor.onFailedChange).toHaveBeenLastCalledWith(true);

    server.setConnected(false);
    server.setConnected(true);
    await pause(60_000);
    expect(server.sentTexts()).toEqual(bodies("one"));

    await server.answer("save");
    expect(editor.onFailedChange).toHaveBeenLastCalledWith(false);
  });

  it("waits before retrying when an unanswered save fails after a reconnect", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    await pause();
    server.setConnected(false);
    server.setConnected(true);

    await server.answer("fail");
    await pause(FIRST_RETRY_MS - 1);
    expect(server.sentTexts()).toHaveLength(1);
    await pause(1);
    expect(server.sentTexts()).toHaveLength(2);
  });

  it("answers flush with whether the text was saved", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    const worked = editor.saver.flush();
    await pause(0);
    await server.answer("save");
    await expect(worked).resolves.toBe(true);

    editor.type("two");
    const hung = editor.saver.flush();
    await pause(NOTE_DRAFT_ACK_MS);
    await expect(hung).resolves.toBe(false);
  });

  it("saves on close, and stops listening for anything else", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    editor.close();
    await pause(0);
    expect(server.sentTexts()).toEqual(bodies("one"));
    await server.answer("save");
    expect(server.listeners.size).toBe(0);

    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("online"));
    await flushOpenNoteDrafts();
    await pause(60_000);
    expect(server.sentTexts()).toHaveLength(1);
  });

  // A save can reach the server even when its answer is an error.
  it.each(["save", "fail"] as const)(
    "deletes a discarded draft again after a late answer: %s",
    async (how) => {
      const server = fakeServer();
      const editor = openEditor(server);
      editor.type("one");
      await pause();

      editor.saver.discardOnClose();
      editor.close();
      expect(server.remove).toHaveBeenCalledTimes(1);
      expect(readLocalDraft(USER, KEY)).toBeNull();

      await server.answer(how);
      expect(server.remove).toHaveBeenCalledTimes(2);
      expect(readLocalDraft(USER, KEY)).toBeNull();
      await pause(60_000);
      expect(server.sentTexts()).toHaveLength(1);
    },
  );

  it("sends nothing between a discard and the close", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    editor.saver.discardOnClose();
    await pause();
    expect(server.sentTexts()).toEqual([]);
  });

  it("starts fresh when it opens again after a discard", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.type("one");
    editor.saver.discardOnClose();
    editor.close();

    editor.reopen();
    editor.type("two");
    await pause();
    expect(server.sentTexts()).toEqual(bodies("two"));
  });

  it("works after closing and opening again, as React does in development", async () => {
    const server = fakeServer();
    const editor = openEditor(server);
    editor.close();
    editor.reopen();
    expect(server.listeners.size).toBe(1);

    editor.type("one");
    await pause();
    expect(server.sentTexts()).toEqual(bodies("one"));
    await server.answer("save");
    expect(readLocalDraft(USER, KEY)?.synced).toBe(true);
  });
});
