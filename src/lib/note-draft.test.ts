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
  verseRefFromDraft,
  writeLocalDraft,
  clearLocalDraft,
  type PersistableDraft,
} from "./note-draft";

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
    clearLocalDraft(key);
  });

  it("prefers the local copy when it is newer than the server", () => {
    writeLocalDraft({
      clientKey: key,
      body: createPlainTextNoteBody("offline"),
      tags: [],
      verseRef: john1,
      updatedAt: 50,
      synced: false,
    });
    const resolved = resolveDraftForOpen({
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
  it("returns null for missing and corrupt rows", () => {
    expect(readLocalDraft("missing")).toBeNull();
    localStorage.setItem("berean:note-draft:bad", "{not json");
    expect(readLocalDraft("bad")).toBeNull();
    localStorage.removeItem("berean:note-draft:bad");
  });
});
