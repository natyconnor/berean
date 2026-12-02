import { afterEach, describe, expect, it } from "vitest";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  editDraftClientKey,
  editDraftHasChanges,
  newDraftClientKey,
  newDraftsToOpen,
  noteIdFromEditDraftClientKey,
  parseNewDraftClientKey,
  readLocalDraft,
  resolveDraftForOpen,
  shouldKeepDraftOnLeave,
  shouldPersistNewDraft,
  takeDiscardOnUnmount,
  verseRefFromDraft,
  writeLocalDraft,
  clearLocalDraft,
  isOrphanEditDraft,
  listLocalDraftsForChapter,
  localDraftStorageKey,
  markDraftForDiscard,
  type PersistableDraft,
} from "./note-draft";

const USER = "user_1";
const OTHER = "user_2";

const john1: VerseRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

function draft(
  overrides: Partial<PersistableDraft> & { clientKey: string },
): PersistableDraft {
  const body = overrides.body ?? createPlainTextNoteBody("hello");
  return {
    content: "hello",
    tags: [],
    verseRef: john1,
    updatedAt: 1,
    ...overrides,
    body,
  };
}

describe("draft client keys", () => {
  it("round-trips a book name with spaces", () => {
    const key = newDraftClientKey("1 Corinthians", 13, "new:4:4");
    expect(parseNewDraftClientKey(key)).toEqual({
      book: "1 Corinthians",
      chapter: 13,
      editorKey: "new:4:4",
    });
  });

  it("parses an edit key to the note id", () => {
    expect(noteIdFromEditDraftClientKey(editDraftClientKey("note_9"))).toBe(
      "note_9",
    );
    expect(parseNewDraftClientKey(editDraftClientKey("note_9"))).toBeNull();
  });
});

describe("F5 / F20 persist rules", () => {
  it("does not persist a new draft with no text", () => {
    expect(shouldPersistNewDraft(createPlainTextNoteBody(""))).toBe(false);
    expect(shouldPersistNewDraft(createPlainTextNoteBody("   "))).toBe(false);
  });

  it("does not persist a tags-only new draft", () => {
    expect(shouldPersistNewDraft(createPlainTextNoteBody(""))).toBe(false);
    expect(shouldKeepDraftOnLeave(createPlainTextNoteBody(""))).toBe(false);
  });

  it("persists a new draft once it has real text", () => {
    expect(shouldPersistNewDraft(createPlainTextNoteBody("a thought"))).toBe(
      true,
    );
  });

  it("deletes on leave after the text is cleared", () => {
    expect(shouldKeepDraftOnLeave(createPlainTextNoteBody("  "))).toBe(false);
  });
});

describe("F21 edit draft changes", () => {
  const saved = {
    body: createPlainTextNoteBody("saved"),
    content: "saved",
    tags: ["grace"],
    verseRef: john1,
  };

  it("does not start a draft when nothing changed", () => {
    expect(
      editDraftHasChanges(
        {
          body: createPlainTextNoteBody("saved"),
          tags: ["grace"],
          verseRef: john1,
        },
        saved,
      ),
    ).toBe(false);
  });

  it("starts a draft when text, tags, or range change", () => {
    expect(
      editDraftHasChanges(
        {
          body: createPlainTextNoteBody("saved!"),
          tags: ["grace"],
          verseRef: john1,
        },
        saved,
      ),
    ).toBe(true);
    expect(
      editDraftHasChanges(
        {
          body: createPlainTextNoteBody("saved"),
          tags: ["grace", "faith"],
          verseRef: john1,
        },
        saved,
      ),
    ).toBe(true);
    expect(
      editDraftHasChanges(
        {
          body: createPlainTextNoteBody("saved"),
          tags: ["grace"],
          verseRef: { ...john1, endVerse: 3 },
        },
        saved,
      ),
    ).toBe(true);
  });
});

describe("F1 / F13 / F14 drafts to open", () => {
  const keyA = newDraftClientKey("John", 1, "new:1:1");
  const keyB = newDraftClientKey("John", 1, "new:2:2");

  it("opens the newest new draft on a span and skips edit drafts", () => {
    const older = draft({
      clientKey: keyA,
      updatedAt: 1,
      body: createPlainTextNoteBody("older"),
    });
    const newer = draft({
      clientKey: keyA,
      updatedAt: 9,
      body: createPlainTextNoteBody("newer"),
      content: "newer",
    });
    const edit = draft({
      clientKey: editDraftClientKey("note_1"),
      noteId: "note_1",
      updatedAt: 20,
    });
    const otherVerse = draft({
      clientKey: keyB,
      verseRef: { ...john1, startVerse: 2, endVerse: 2 },
      updatedAt: 3,
      body: createPlainTextNoteBody("v2"),
      content: "v2",
    });

    const opened = newDraftsToOpen({
      drafts: [older, newer, edit, otherVerse],
      openClientKeys: new Set(),
      openSpans: new Set(),
    });
    expect(opened.map((row) => row.content).sort()).toEqual(["newer", "v2"]);
  });

  it("does not overwrite a span that already has an open editor", () => {
    const opened = newDraftsToOpen({
      drafts: [
        draft({
          clientKey: keyA,
          body: createPlainTextNoteBody("remote"),
          content: "remote",
        }),
      ],
      openClientKeys: new Set(),
      openSpans: new Set(["John:1:1:1:verse"]),
    });
    expect(opened).toEqual([]);
  });

  it("skips a client key that is already open", () => {
    const opened = newDraftsToOpen({
      drafts: [draft({ clientKey: keyA })],
      openClientKeys: new Set([keyA]),
      openSpans: new Set(),
    });
    expect(opened).toEqual([]);
  });
});

describe("F18 local copy", () => {
  const key = newDraftClientKey("John", 1, "new:1:1");

  afterEach(() => {
    clearLocalDraft(USER, key);
  });

  it("prefers unsynced local edits over the server", () => {
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("offline"),
      tags: [],
      verseRef: john1,
      updatedAt: 50,
      synced: false,
    });
    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey: key,
      server: draft({
        clientKey: key,
        updatedAt: 10,
        body: createPlainTextNoteBody("server"),
        content: "server",
      }),
    });
    expect(resolved?.content).toBe("offline");
  });

  it("shows an unsynced local copy even if the server row has a later clock", () => {
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("reconnect last"),
      tags: [],
      verseRef: john1,
      updatedAt: 1,
      synced: false,
    });
    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey: key,
      server: draft({
        clientKey: key,
        updatedAt: 20,
        body: createPlainTextNoteBody("earlier reconnect"),
        content: "earlier reconnect",
      }),
    });
    expect(resolved?.content).toBe("reconnect last");
    expect(readLocalDraft(USER, key)?.synced).toBe(false);
  });

  it("device A reloads the newer server text after sitting idle on the old copy", () => {
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("BASETEXT"),
      tags: [],
      verseRef: john1,
      updatedAt: Date.now() + 10_000,
      synced: true,
    });
    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey: key,
      server: draft({
        clientKey: key,
        updatedAt: 1,
        body: createPlainTextNoteBody("NEWERTEXT"),
        content: "NEWERTEXT",
      }),
    });
    expect(resolved?.content).toBe("NEWERTEXT");
  });

  it("an idle second tab reloads the text the first tab saved", () => {
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("TABBASE"),
      tags: [],
      verseRef: john1,
      updatedAt: Date.now() + 10_000,
      synced: true,
    });
    const resolved = resolveDraftForOpen({
      userId: USER,
      clientKey: key,
      server: draft({
        clientKey: key,
        updatedAt: 2,
        body: createPlainTextNoteBody("TAB1NEWER"),
        content: "TAB1NEWER",
      }),
    });
    expect(resolved?.content).toBe("TAB1NEWER");
  });
});

describe("orphan edit drafts", () => {
  const noteId = "note_gone";
  const key = editDraftClientKey(noteId);

  afterEach(() => {
    clearLocalDraft(USER, key);
    takeDiscardOnUnmount(key);
  });

  it("treats an edit draft as orphaned when the note is gone", () => {
    expect(
      isOrphanEditDraft({ clientKey: key, noteId }, new Set(["other"])),
    ).toBe(true);
    expect(
      isOrphanEditDraft({ clientKey: key, noteId }, new Set([noteId])),
    ).toBe(false);
    expect(
      isOrphanEditDraft(
        { clientKey: newDraftClientKey("John", 1, "new:1:1") },
        new Set(),
      ),
    ).toBe(false);
  });

  it("clears the local key when marked for discard", () => {
    writeLocalDraft(USER, {
      clientKey: key,
      noteId,
      body: createPlainTextNoteBody("edit"),
      tags: [],
      verseRef: john1,
      updatedAt: 1,
      synced: false,
    });
    markDraftForDiscard(key, USER);
    expect(readLocalDraft(USER, key)).toBeNull();
    expect(takeDiscardOnUnmount(key)).toBe(true);
  });
});

describe("verseRefFromDraft", () => {
  it("keeps chapter scope", () => {
    expect(
      verseRefFromDraft({
        book: "Genesis",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      }),
    ).toEqual({
      book: "Genesis",
      chapter: 1,
      startVerse: 1,
      endVerse: 1,
      scope: "chapter",
    });
  });
});

describe("readLocalDraft", () => {
  it("keys local copies as berean:note-draft:{userId}:{clientKey}", () => {
    expect(localDraftStorageKey("user_1", "new/John/1/new:1:1")).toBe(
      "berean:note-draft:user_1:new/John/1/new:1:1",
    );
  });

  it("returns null for missing and corrupt rows", () => {
    expect(readLocalDraft(USER, "missing")).toBeNull();
    localStorage.setItem(localDraftStorageKey(USER, "bad"), "{not json");
    expect(readLocalDraft(USER, "bad")).toBeNull();
    localStorage.removeItem(localDraftStorageKey(USER, "bad"));
  });

  it("scopes local copies by user so another account does not see them", () => {
    const key = newDraftClientKey("John", 1, "new:1:1");
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("alice"),
      tags: [],
      verseRef: john1,
      updatedAt: 1,
      synced: false,
    });
    expect(readLocalDraft(OTHER, key)).toBeNull();
    expect(readLocalDraft(USER, key)?.body).toEqual(
      createPlainTextNoteBody("alice"),
    );
    expect(localStorage.getItem(localDraftStorageKey(USER, key))).toBeTruthy();
    expect(localStorage.getItem(localDraftStorageKey(OTHER, key))).toBeNull();
    writeLocalDraft(OTHER, {
      clientKey: key,
      body: createPlainTextNoteBody("bob"),
      tags: [],
      verseRef: john1,
      updatedAt: 1,
      synced: false,
    });
    expect(listLocalDraftsForChapter(USER, "John", 1)).toHaveLength(1);
    expect(listLocalDraftsForChapter(USER, "John", 1)[0]?.body).toEqual(
      createPlainTextNoteBody("alice"),
    );
    expect(listLocalDraftsForChapter(OTHER, "John", 1)[0]?.body).toEqual(
      createPlainTextNoteBody("bob"),
    );
    clearLocalDraft(USER, key);
    clearLocalDraft(OTHER, key);
  });

  it("keeps a user's local copy after sign-out so it is there on sign-in", () => {
    const key = newDraftClientKey("John", 1, "new:1:1");
    writeLocalDraft(USER, {
      clientKey: key,
      body: createPlainTextNoteBody("still mine"),
      tags: [],
      verseRef: john1,
      updatedAt: 1,
      synced: false,
    });
    expect(readLocalDraft(OTHER, key)).toBeNull();
    expect(readLocalDraft(USER, key)?.body).toEqual(
      createPlainTextNoteBody("still mine"),
    );
    clearLocalDraft(USER, key);
  });
});
