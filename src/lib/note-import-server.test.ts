import { describe, expect, it } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { importNotesBatch } from "../../convex/noteTransfer";
import {
  createFakeConvexCtx,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";

const USER = "users:u1" as Id<"users">;
const OTHER_USER = "users:u2" as Id<"users">;

interface ImportedNote {
  book: string;
  chapter: number;
  verse: number;
  content: string;
  tags: string[];
}

const importHandler = (
  importNotesBatch as unknown as {
    _handler: (
      ctx: MutationCtx,
      args: { notes: ImportedNote[] },
    ) => Promise<{ importedCount: number; duplicateCount: number }>;
  }
)._handler;

const john = (
  verse: number,
  content: string,
  tags: string[] = [],
): ImportedNote => ({ book: "John", chapter: 3, verse, content, tags });

function signedInFake(): FakeConvexCtx {
  const fake = createFakeConvexCtx();
  fake.signIn(USER);
  return fake;
}

/** A saved note, linked to John 3 verses (or the whole chapter) if given. */
async function saveNote(
  fake: FakeConvexCtx,
  userId: Id<"users">,
  content: string,
  ref?: { startVerse: number; endVerse: number; scope?: "chapter" },
) {
  const noteId = await fake.ctx.db.insert("notes", {
    userId,
    content,
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  });
  if (!ref) return;
  const verseRefId = await fake.ctx.db.insert("verseRefs", {
    userId,
    book: "John",
    chapter: 3,
    ...ref,
  });
  await fake.ctx.db.insert("noteVerseLinks", { userId, noteId, verseRefId });
}

/** Every link as "book chapter:verse → note text". */
function linkedNotes(fake: FakeConvexCtx): string[] {
  return fake.rows("noteVerseLinks").map((link) => {
    const ref = fake.get(link.verseRefId as string);
    const note = fake.get(link.noteId as string);
    return `${String(ref?.book)} ${String(ref?.chapter)}:${String(ref?.startVerse)} → ${String(note?.content)}`;
  });
}

describe("noteTransfer.importNotesBatch", () => {
  it("saves each note with its body and links it to its verse", async () => {
    const fake = signedInFake();
    const result = await importHandler(fake.ctx, {
      notes: [john(16, "God loved\nthe world"), john(17, "Not to condemn")],
    });

    expect(result).toEqual({ importedCount: 2, duplicateCount: 0 });
    expect(linkedNotes(fake)).toEqual([
      "John 3:16 → God loved\nthe world",
      "John 3:17 → Not to condemn",
    ]);
    expect(fake.rows("notes")[0]).toMatchObject({
      userId: USER,
      body: {
        version: 1,
        segments: [
          { type: "text", text: "God loved" },
          { type: "lineBreak" },
          { type: "text", text: "the world" },
        ],
      },
    });
  });

  it("reuses one verse ref for several notes on a verse", async () => {
    const fake = signedInFake();
    await importHandler(fake.ctx, {
      notes: [john(16, "first"), john(16, "second")],
    });
    expect(fake.rows("verseRefs")).toHaveLength(1);
    expect(linkedNotes(fake)).toEqual([
      "John 3:16 → first",
      "John 3:16 → second",
    ]);
  });

  it("keeps tags and note totals in step across a full batch", async () => {
    const fake = signedInFake();
    await saveNote(fake, USER, "already here");
    // The settings page sends at most 100 notes per call.
    const notes = Array.from({ length: 100 }, (_, i) =>
      john((i % 36) + 1, `note ${i}`, i < 10 ? [" Grace ", "grace"] : []),
    );
    expect(await importHandler(fake.ctx, { notes })).toEqual({
      importedCount: 100,
      duplicateCount: 0,
    });

    expect(fake.rows("notes")).toHaveLength(101);
    expect(fake.rows("notes")[1]?.tags).toEqual(["grace"]);
    expect(fake.rows("verseRefs")).toHaveLength(36);
    expect(fake.rows("userTags")).toEqual([
      expect.objectContaining({ userId: USER, tag: "grace" }),
    ]);
    expect(fake.rows("userOnboardingMilestones")).toEqual([
      expect.objectContaining({
        notesCount: 101,
        taggedNotesCount: 10,
        tagCounts: [{ tag: "grace", count: 10 }],
      }),
    ]);
  });

  it("skips notes already saved or repeated in the batch", async () => {
    const fake = signedInFake();
    await saveNote(fake, USER, "two\r\nlines", {
      startVerse: 16,
      endVerse: 16,
    });
    const result = await importHandler(fake.ctx, {
      notes: [john(16, "two\nlines"), john(17, "new"), john(17, "new")],
    });
    expect(result).toEqual({ importedCount: 1, duplicateCount: 2 });
    expect(linkedNotes(fake)).toEqual([
      "John 3:16 → two\r\nlines",
      "John 3:17 → new",
    ]);
  });

  it("imports the same text on a different verse", async () => {
    const fake = signedInFake();
    await saveNote(fake, USER, "Amen", { startVerse: 16, endVerse: 16 });
    const result = await importHandler(fake.ctx, {
      notes: [
        john(16, "Amen"),
        john(17, "Amen"),
        { ...john(16, "Amen"), chapter: 4 },
        { ...john(16, "Amen"), book: "Mark" },
      ],
    });
    expect(result).toEqual({ importedCount: 3, duplicateCount: 1 });
    expect(linkedNotes(fake)).toEqual([
      "John 3:16 → Amen",
      "John 3:17 → Amen",
      "John 4:16 → Amen",
      "Mark 3:16 → Amen",
    ]);
  });

  it("imports text that is only saved on a note with no verse", async () => {
    const fake = signedInFake();
    await saveNote(fake, USER, "Amen");
    expect(
      await importHandler(fake.ctx, { notes: [john(16, "Amen")] }),
    ).toEqual({ importedCount: 1, duplicateCount: 0 });
  });

  it("recognises range and chapter notes on the verse export puts them on", async () => {
    const fake = signedInFake();
    await saveNote(fake, USER, "range", { startVerse: 16, endVerse: 18 });
    await saveNote(fake, USER, "chapter", {
      startVerse: 1,
      endVerse: 1,
      scope: "chapter",
    });
    expect(
      await importHandler(fake.ctx, {
        notes: [john(16, "range"), john(1, "chapter")],
      }),
    ).toEqual({ importedCount: 0, duplicateCount: 2 });
  });

  it("adds nothing when the same batch is sent again", async () => {
    const fake = signedInFake();
    const notes = [john(16, "a\n\nb", ["grace"]), john(17, "c")];
    await importHandler(fake.ctx, { notes });
    expect(await importHandler(fake.ctx, { notes })).toEqual({
      importedCount: 0,
      duplicateCount: 2,
    });
    expect(fake.rows("notes")).toHaveLength(2);
    expect(fake.rows("noteVerseLinks")).toHaveLength(2);
    expect(fake.rows("userOnboardingMilestones")[0]?.notesCount).toBe(2);
  });

  it("skips blank notes without calling them duplicates", async () => {
    const fake = signedInFake();
    const result = await importHandler(fake.ctx, {
      notes: [john(16, ""), john(17, " \n "), john(18, "kept")],
    });
    expect(result).toEqual({ importedCount: 1, duplicateCount: 0 });
    expect(fake.rows("notes")).toHaveLength(1);
  });

  it("doesn't match another user's notes", async () => {
    const fake = signedInFake();
    await saveNote(fake, OTHER_USER, "shared words", {
      startVerse: 16,
      endVerse: 16,
    });
    expect(
      await importHandler(fake.ctx, { notes: [john(16, "shared words")] }),
    ).toEqual({ importedCount: 1, duplicateCount: 0 });
  });

  it("rejects a signed-out caller", async () => {
    const fake = createFakeConvexCtx();
    await expect(
      importHandler(fake.ctx, { notes: [john(16, "note")] }),
    ).rejects.toThrow("Not authenticated");
    expect(fake.rows("notes")).toEqual([]);
  });
});
