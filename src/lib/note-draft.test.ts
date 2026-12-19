import { afterEach, describe, expect, it, vi } from "vitest";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import {
  checkedNow,
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  chapterHasDraftRing,
  chapterNewDraftClientKey,
  editDraftClientKey,
  editDraftHasChanges,
  editDraftNoteIds,
  draftRingKindForVerse,
  newestChapterNewDraft,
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
  listLocalDeletedAtByClientKey,
  listLocalDraftsForChapter,
  localDraftStorageKey,
  markDraftForDiscard,
  markLocalDraftDeleted,
  mergeChapterDrafts,
  draftHasLocalEdits,
  shouldCloseForRemoteDone,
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

  it("uses one client key for a chapter's unfinished new note", () => {
    expect(chapterNewDraftClientKey("John", 1)).toBe("new/John/1/chapter");
    expect(
      parseNewDraftClientKey(chapterNewDraftClientKey("1 Corinthians", 13)),
    ).toEqual({
      book: "1 Corinthians",
      chapter: 13,
      editorKey: "chapter",
    });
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

  it("opens a range draft in its own editor alongside a verse draft", () => {
    const verseKey = newDraftClientKey("John", 1, "new:8:8");
    const rangeKey = newDraftClientKey("John", 1, "new:8:10");
    const secondKey = newDraftClientKey("John", 1, "new:6:6");
    const opened = newDraftsToOpen({
      drafts: [
        draft({
          clientKey: verseKey,
          verseRef: { ...john1, startVerse: 8, endVerse: 8 },
          body: createPlainTextNoteBody("verse"),
          content: "verse",
        }),
        draft({
          clientKey: rangeKey,
          verseRef: { ...john1, startVerse: 8, endVerse: 10 },
          body: createPlainTextNoteBody("range"),
          content: "range",
        }),
        draft({
          clientKey: secondKey,
          verseRef: { ...john1, startVerse: 6, endVerse: 6 },
          body: createPlainTextNoteBody("second"),
          content: "second",
        }),
        draft({
          clientKey: editDraftClientKey("note_6"),
          noteId: "note_6",
          verseRef: { ...john1, startVerse: 6, endVerse: 6 },
        }),
      ],
      openClientKeys: new Set(),
      openSpans: new Set(),
    });
    expect(opened.map((row) => row.clientKey).sort()).toEqual(
      [rangeKey, secondKey, verseKey].sort(),
    );
  });

  it("does not open a chapter draft as a verse editor", () => {
    const opened = newDraftsToOpen({
      drafts: [
        draft({
          clientKey: newDraftClientKey("John", 1, "new:1:1"),
          verseRef: { ...john1, scope: "chapter" },
        }),
      ],
      openClientKeys: new Set(),
      openSpans: new Set(),
    });
    expect(opened).toEqual([]);
  });
});

describe("F22 / F23 remote Done", () => {
  it("closes when the draft is gone, a note appeared, and this device did not type", () => {
    expect(
      shouldCloseForRemoteDone({
        draftStillPresent: false,
        locallyEdited: false,
        noteAppearedOnSpan: true,
      }),
    ).toBe(true);
  });

  it("keeps the editor open when this device typed", () => {
    expect(
      shouldCloseForRemoteDone({
        draftStillPresent: false,
        locallyEdited: true,
        noteAppearedOnSpan: true,
      }),
    ).toBe(false);
  });

  it("keeps the editor open when the other device only deleted the draft", () => {
    expect(
      shouldCloseForRemoteDone({
        draftStillPresent: false,
        locallyEdited: false,
        noteAppearedOnSpan: false,
      }),
    ).toBe(false);
  });

  it("treats an unsynced copy with new text as a local edit", () => {
    expect(
      draftHasLocalEdits(
        {
          clientKey: "new/John/1/new:1:1",
          body: createPlainTextNoteBody("typed on B"),
          tags: [],
          verseRef: john1,
          updatedAt: 20,
          synced: false,
        },
        { body: "shared" },
      ),
    ).toBe(true);
  });

  it("treats a synced copy with new text as a local edit", () => {
    expect(
      draftHasLocalEdits(
        {
          clientKey: "new/John/1/new:1:1",
          body: createPlainTextNoteBody("Btyped"),
          tags: [],
          verseRef: john1,
          updatedAt: 20,
          synced: true,
        },
        { body: "shared" },
      ),
    ).toBe(true);
  });

  it("does not treat a range-only unsynced copy as a local edit", () => {
    expect(
      draftHasLocalEdits(
        {
          clientKey: "new/John/1/new:1:1",
          body: createPlainTextNoteBody("shared"),
          tags: [],
          verseRef: { ...john1, endVerse: 2 },
          updatedAt: 20,
          synced: false,
        },
        { body: "shared" },
      ),
    ).toBe(false);
  });

  it("closes on remote Done when the leftover draft is a range-only local copy", () => {
    expect(
      shouldCloseForRemoteDone({
        draftStillPresent: true,
        locallyEdited: false,
        noteAppearedOnSpan: true,
        local: {
          clientKey: "new/John/1/new:1:1",
          body: createPlainTextNoteBody("shared"),
          tags: [],
          verseRef: { ...john1, endVerse: 2 },
          updatedAt: 20,
          synced: false,
        },
      }),
    ).toBe(true);
  });

  it("keeps the editor when the draft is still on the server and this device has no local copy", () => {
    expect(
      shouldCloseForRemoteDone({
        draftStillPresent: true,
        locallyEdited: false,
        noteAppearedOnSpan: true,
      }),
    ).toBe(false);
  });

  it("does not treat a matching copy as a local edit, synced or not", () => {
    const matching = {
      clientKey: "new/John/1/new:1:1",
      body: createPlainTextNoteBody("shared"),
      tags: [],
      verseRef: john1,
      updatedAt: 10,
      synced: false,
    };
    expect(draftHasLocalEdits(matching, { body: "shared" })).toBe(false);
    expect(
      draftHasLocalEdits({ ...matching, synced: true }, { body: "shared" }),
    ).toBe(false);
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

describe("draft rings (F6, F7, F9, F10)", () => {
  it("shows a verse ring when a draft exists for that verse", () => {
    expect(
      draftRingKindForVerse([draft({ clientKey: "new/John/1/a" })], 1),
    ).toBe("verse");
  });

  it("shows a range ring on every verse in the draft's span", () => {
    const range = draft({
      clientKey: "new/John/1/range",
      verseRef: { book: "John", chapter: 1, startVerse: 2, endVerse: 4 },
    });
    expect(draftRingKindForVerse([range], 1)).toBeNull();
    expect(draftRingKindForVerse([range], 2)).toBe("range");
    expect(draftRingKindForVerse([range], 3)).toBe("range");
    expect(draftRingKindForVerse([range], 4)).toBe("range");
    expect(draftRingKindForVerse([range], 5)).toBeNull();
  });

  it("goes away after Done or Delete remove the draft", () => {
    const rows = [draft({ clientKey: "new/John/1/a" })];
    expect(draftRingKindForVerse(rows, 1)).toBe("verse");
    expect(draftRingKindForVerse([], 1)).toBeNull();
  });

  it("follows a server draft from another device", () => {
    const fromServer = draft({
      clientKey: "new/John/1/phone",
      content: "typed on my phone",
      body: createPlainTextNoteBody("typed on my phone"),
      updatedAt: 99,
    });
    expect(draftRingKindForVerse([fromServer], 1)).toBe("verse");
  });

  it("keeps one ring when several drafts cover the same verse", () => {
    expect(
      draftRingKindForVerse(
        [
          draft({ clientKey: "new/John/1/a" }),
          draft({ clientKey: "edit/note_1", noteId: "note_1" }),
        ],
        1,
      ),
    ).toBe("verse");
  });

  it("uses the range colour when a range draft and a verse draft both cover the verse", () => {
    expect(
      draftRingKindForVerse(
        [
          draft({ clientKey: "new/John/1/a" }),
          draft({
            clientKey: "new/John/1/range",
            verseRef: { book: "John", chapter: 1, startVerse: 1, endVerse: 3 },
          }),
        ],
        1,
      ),
    ).toBe("range");
  });

  it("does not mark verses for a chapter draft", () => {
    expect(
      draftRingKindForVerse(
        [
          draft({
            clientKey: "new/John/1/chapter",
            verseRef: {
              book: "John",
              chapter: 1,
              startVerse: 1,
              endVerse: 1,
              scope: "chapter",
            },
          }),
        ],
        1,
      ),
    ).toBeNull();
  });

  it("does not mark a draft with no text", () => {
    expect(
      draftRingKindForVerse(
        [
          draft({
            clientKey: "new/John/1/empty",
            content: "   ",
            body: createPlainTextNoteBody("   "),
          }),
        ],
        1,
      ),
    ).toBeNull();
  });

  it("names the saved note that has an edit draft", () => {
    expect(
      editDraftNoteIds([
        draft({ clientKey: "new/John/1/a" }),
        draft({ clientKey: "edit/note_9", noteId: "note_9" }),
      ]),
    ).toEqual(new Set(["note_9"]));
  });

  it("includes a chapter note that has an edit draft", () => {
    expect(
      editDraftNoteIds([
        draft({
          clientKey: editDraftClientKey("note_ch"),
          noteId: "note_ch",
          verseRef: { ...john1, scope: "chapter" },
        }),
      ]),
    ).toEqual(new Set(["note_ch"]));
  });

  it("drops the edit-draft mark after Delete", () => {
    expect(editDraftNoteIds([])).toEqual(new Set());
  });
});

describe("chapter draft ring and single new draft", () => {
  const chapterRef: VerseRef = { ...john1, scope: "chapter" };
  const chapterKey = chapterNewDraftClientKey("John", 1);

  it("rings when a chapter-scoped draft has text", () => {
    expect(
      chapterHasDraftRing([
        draft({ clientKey: chapterKey, verseRef: chapterRef }),
      ]),
    ).toBe(true);
  });

  it("does not ring a verse draft or an empty chapter draft", () => {
    expect(chapterHasDraftRing([draft({ clientKey: "new/John/1/a" })])).toBe(
      false,
    );
    expect(
      chapterHasDraftRing([
        draft({
          clientKey: chapterKey,
          verseRef: chapterRef,
          content: "   ",
          body: createPlainTextNoteBody("   "),
        }),
      ]),
    ).toBe(false);
  });

  it("picks the newest unfinished new chapter note", () => {
    const older = draft({
      clientKey: "new/John/1/phone",
      verseRef: chapterRef,
      updatedAt: 1,
      body: createPlainTextNoteBody("older"),
      content: "older",
    });
    const newer = draft({
      clientKey: chapterKey,
      verseRef: chapterRef,
      updatedAt: 9,
      body: createPlainTextNoteBody("newer"),
      content: "newer",
    });
    const edit = draft({
      clientKey: editDraftClientKey("note_ch"),
      noteId: "note_ch",
      verseRef: chapterRef,
      updatedAt: 20,
    });
    expect(newestChapterNewDraft([older, newer, edit])?.clientKey).toBe(
      chapterKey,
    );
    expect(newestChapterNewDraft([older, newer, edit])?.content).toBe("newer");
  });

  it("does not invent a second new chapter draft", () => {
    expect(newestChapterNewDraft([])).toBeNull();
    expect(
      newestChapterNewDraft([
        draft({
          clientKey: chapterKey,
          verseRef: chapterRef,
          noteId: "note_ch",
        }),
      ]),
    ).toBeNull();
  });
});

describe("mergeChapterDrafts", () => {
  const key = newDraftClientKey("John", 1, "new:12:12");
  const editKey = editDraftClientKey("note-6");
  const verse12: VerseRef = {
    book: "John",
    chapter: 1,
    startVerse: 12,
    endVerse: 12,
  };

  afterEach(() => {
    clearLocalDraft(USER, key);
    clearLocalDraft(USER, editKey);
    localStorage.removeItem(`berean:note-draft-deleted:${USER}:${key}`);
    localStorage.removeItem(`berean:note-draft-deleted:${USER}:${editKey}`);
  });

  it("includes an unsynced local draft when the server list is empty", () => {
    const local = {
      clientKey: key,
      body: createPlainTextNoteBody("offline only"),
      tags: [],
      verseRef: verse12,
      updatedAt: 1,
      synced: false as const,
    };
    const merged = mergeChapterDrafts({
      server: [],
      locals: [local],
      deletedAtByClientKey: new Map(),
      liveNoteIds: new Set(),
    });
    expect(merged).toEqual([
      expect.objectContaining({
        clientKey: key,
        content: "offline only",
        verseRef: verse12,
      }),
    ]);
    expect(draftRingKindForVerse(merged, 12)).toBe("verse");
  });

  it("includes an unsynced local draft when the server list has not loaded", () => {
    const merged = mergeChapterDrafts({
      server: null,
      locals: [
        {
          clientKey: key,
          body: createPlainTextNoteBody("offline only"),
          tags: [],
          verseRef: verse12,
          updatedAt: 1,
          synced: false,
        },
      ],
      deletedAtByClientKey: new Map(),
      liveNoteIds: null,
    });
    expect(merged[0]?.content).toBe("offline only");
  });

  it("includes an unsynced edit draft so the pencil can ring", () => {
    const merged = mergeChapterDrafts({
      server: [],
      locals: [
        {
          clientKey: editKey,
          noteId: "note-6",
          body: createPlainTextNoteBody("saved OFFLINE-EDIT"),
          tags: [],
          verseRef: {
            book: "John",
            chapter: 1,
            startVerse: 6,
            endVerse: 6,
          },
          updatedAt: 2,
          synced: false,
        },
      ],
      deletedAtByClientKey: new Map(),
      liveNoteIds: new Set(["note-6"]),
    });
    expect(editDraftNoteIds(merged)).toEqual(new Set(["note-6"]));
  });

  it("stores a checked-clock delete time, not the raw device clock", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);
    resetServerClockForTests();
    setServerClockGap(-86_400_000);
    markLocalDraftDeleted(USER, key);
    expect(listLocalDeletedAtByClientKey(USER).get(key)).toBe(checkedNow());
    expect(listLocalDeletedAtByClientKey(USER).get(key)).not.toBe(Date.now());
    vi.restoreAllMocks();
    resetServerClockForTests();
  });

  it("hides a server draft after a local delete", () => {
    markLocalDraftDeleted(USER, key);
    const deletedAt = listLocalDeletedAtByClientKey(USER).get(key);
    expect(deletedAt).toEqual(expect.any(Number));
    const merged = mergeChapterDrafts({
      server: [
        draft({
          clientKey: key,
          content: "still on the server",
          body: createPlainTextNoteBody("still on the server"),
          verseRef: verse12,
          updatedAt: 1,
        }),
      ],
      locals: [],
      deletedAtByClientKey: listLocalDeletedAtByClientKey(USER),
      liveNoteIds: new Set(),
    });
    expect(merged).toEqual([]);
    expect(draftRingKindForVerse(merged, 12)).toBeNull();
  });

  it("shows the server row again when it is newer than the local delete", () => {
    markLocalDraftDeleted(USER, key);
    const merged = mergeChapterDrafts({
      server: [
        draft({
          clientKey: key,
          content: "typed on another device",
          body: createPlainTextNoteBody("typed on another device"),
          verseRef: verse12,
          updatedAt: Date.now() + 10_000,
        }),
      ],
      locals: [],
      deletedAtByClientKey: listLocalDeletedAtByClientKey(USER),
      liveNoteIds: new Set(),
    });
    expect(merged[0]?.content).toBe("typed on another device");
  });

  it("keeps a delete under a skewed clock and restores a newer checked edit", () => {
    resetServerClockForTests();
    setServerClockGap(-86_400_000);
    markLocalDraftDeleted(USER, key);
    const deletedAt = listLocalDeletedAtByClientKey(USER).get(key)!;
    expect(
      mergeChapterDrafts({
        server: [
          draft({
            clientKey: key,
            content: "stale after delete",
            body: createPlainTextNoteBody("stale after delete"),
            verseRef: verse12,
            updatedAt: deletedAt,
          }),
        ],
        locals: [],
        deletedAtByClientKey: listLocalDeletedAtByClientKey(USER),
        liveNoteIds: new Set(),
      }),
    ).toEqual([]);
    expect(
      mergeChapterDrafts({
        server: [
          draft({
            clientKey: key,
            content: "typed after delete",
            body: createPlainTextNoteBody("typed after delete"),
            verseRef: verse12,
            updatedAt: deletedAt + 1,
          }),
        ],
        locals: [],
        deletedAtByClientKey: listLocalDeletedAtByClientKey(USER),
        liveNoteIds: new Set(),
      })[0]?.content,
    ).toBe("typed after delete");
    resetServerClockForTests();
  });
});
