import type { FunctionReference, FunctionReturnType } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { createSampleBackend } from "./sample-backend";
import {
  clearSampleWork,
  readSampleWork,
  subscribeSampleWork,
  visitorWork,
} from "./sample-work";

const JOHN_1 = { book: "John", chapter: 1 };
const verseRef = { ...JOHN_1, startVerse: 5, endVerse: 5 };
const body = (text: string) => ({
  version: 1 as const,
  segments: [{ type: "text" as const, text }],
});

const serverAction = vi.fn();
let backend: ReturnType<typeof createSampleBackend>;

function read<Ref extends FunctionReference<"query">>(
  reference: Ref,
  args: Ref["_args"],
): FunctionReturnType<Ref> {
  return backend.watchQuery(reference, args).localQueryResult()!;
}

function notes() {
  return read(api.noteVerseLinks.getNotesForChapter, JOHN_1).flatMap(
    (entry) => entry.notes,
  );
}

beforeEach(() => {
  localStorage.clear();
  serverAction.mockReset();
  backend = createSampleBackend({ action: serverAction });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the sample's example note", () => {
  it("is there from the start, and isn't the visitor's", () => {
    expect(notes()).toMatchObject([{ tags: ["example"] }]);
    expect(notes()[0].content).toContain("Genesis 1:1");
    expect(visitorWork(readSampleWork())).toBeNull();
    expect(read(api.tags.listCatalog, {})).toEqual([]);
  });

  it("becomes theirs, without its tag, once they edit it", async () => {
    await backend.mutation(api.notes.update, {
      id: notes()[0]._id,
      body: body("Mine now"),
      tags: ["example", "creation"],
    });

    expect(visitorWork(readSampleWork())?.notes).toMatchObject([
      { body: body("Mine now"), tags: ["creation"] },
    ]);
  });

  it("stays deleted", async () => {
    await backend.mutation(api.notes.remove, { id: notes()[0]._id });
    expect(notes()).toEqual([]);
    expect(visitorWork(readSampleWork())).toBeNull();
  });
});

describe("the sample's saved work", () => {
  it("keeps notes, highlights and hearts for the next visit", async () => {
    await backend.mutation(api.notes.create, {
      body: body("Light"),
      tags: ["Light"],
      verseRef,
    });
    await backend.mutation(api.highlights.create, {
      ...JOHN_1,
      verse: 5,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
    });
    await backend.mutation(api.savedVerses.toggle, verseRef);

    backend = createSampleBackend({ action: serverAction });
    expect(notes().map((note) => note.content)).toContain("Light");
    expect(read(api.highlights.getForChapter, JOHN_1)).toMatchObject([
      { verse: 5, startOffset: 0, endOffset: 4, color: "yellow" },
    ]);
    expect(read(api.savedVerses.listForChapter, JOHN_1)).toMatchObject([
      { startVerse: 5, endVerse: 5 },
    ]);

    await backend.mutation(api.savedVerses.toggle, verseRef);
    expect(read(api.savedVerses.listForChapter, JOHN_1)).toEqual([]);
  });

  it("replaces a draft under the same key, and drops an emptied one", async () => {
    const draft = { clientKey: "k", tags: [], verseRef, clientUpdatedAt: 1 };
    const save = (text: string) =>
      backend.mutation(api.noteDrafts.upsert, { ...draft, body: body(text) });
    const drafts = () => read(api.noteDrafts.listForChapter, JOHN_1);

    await save("one");
    await save("two");
    expect(drafts()).toMatchObject([{ clientKey: "k", content: "two" }]);
    await save(" ");
    expect(drafts()).toEqual([]);
  });

  it("gives the same result back until the work changes, then tells readers", async () => {
    const before = notes();
    const first = read(api.noteVerseLinks.getNotesForChapter, JOHN_1);
    expect(read(api.noteVerseLinks.getNotesForChapter, JOHN_1)).toBe(first);

    const listener = vi.fn();
    const stop = subscribeSampleWork(listener);
    await backend.mutation(api.notes.create, {
      body: body("New"),
      tags: [],
      verseRef,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(notes()).toHaveLength(before.length + 1);
    clearSampleWork();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it("fails a save the browser refuses", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await expect(
      backend.mutation(api.notes.create, {
        body: body("Lost"),
        tags: [],
        verseRef,
      }),
    ).rejects.toThrow();
    expect(notes().map((note) => note.content)).not.toContain("Lost");
  });

  it("starts over when the saved text can't be read", () => {
    localStorage.setItem("berean:sample-work", "{not json");
    expect(notes()).toHaveLength(1);
  });
});

describe("what the sample can't do", () => {
  it("only asks the server for its own chapters", async () => {
    serverAction.mockResolvedValue("text");
    await expect(
      backend.action(api.esv.getPassage, { query: "John 1" }),
    ).resolves.toBe("text");
    expect(serverAction).toHaveBeenCalledWith(api.sampleChapter.getText, {
      query: "John 1",
    });

    await expect(
      backend.action(api.esv.getPassage, { query: "Romans 8" }),
    ).rejects.toThrow("Sign in to read Romans 8.");
    expect(serverAction).toHaveBeenCalledTimes(1);
  });

  it("refuses any other write", async () => {
    await expect(
      backend.mutation(api.packs.remove, { id: "p" as Id<"packs"> }),
    ).rejects.toThrow("can't run packs:remove");
  });
});
