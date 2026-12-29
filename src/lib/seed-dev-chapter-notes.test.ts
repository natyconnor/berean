import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { SAMPLE_DATA_FLAG } from "../../convex/lib/seed/devSeedSupport";
import { seedDevChapterNotes } from "../../convex/seed";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER = "users:u" as Id<"users">;
const NOW = Date.parse("2026-07-12T16:00:00.000Z");

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const seedHandler = (seedDevChapterNotes as unknown as { _handler: Handler })
  ._handler;

beforeEach(() => {
  vi.stubEnv(SAMPLE_DATA_FLAG, "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("seedDevChapterNotes", () => {
  it("refuses, and keeps the notes, when the sample data setting is unset", async () => {
    vi.stubEnv(SAMPLE_DATA_FLAG, undefined);
    const fake = createFakeConvexCtx();
    fake.signIn(USER);
    await fake.ctx.db.insert("notes", {
      userId: USER,
      content: "Mine",
      tags: [],
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(
      seedHandler(fake.ctx, { confirmReplace: true, seed: 1 }),
    ).rejects.toThrow(/sample data is off on this deployment/i);
    expect(fake.rows("notes")).toMatchObject([{ content: "Mine" }]);
  });

  it("replaces notes and their links, but keeps verses that hearts use", async () => {
    const fake = createFakeConvexCtx();
    fake.signIn(USER);
    const { db } = fake.ctx;
    const verseRefId = await db.insert("verseRefs", {
      userId: USER,
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
    await db.insert("savedVerses", {
      userId: USER,
      verseRefId,
      book: "John",
      chapter: 3,
      createdAt: NOW,
    });
    const noteId = await db.insert("notes", {
      userId: USER,
      content: "Old note",
      tags: [],
      createdAt: NOW,
      updatedAt: NOW,
    });
    const link = { userId: USER, noteId, verseRefId };
    await db.insert("noteVerseLinks", link);
    await db.insert("noteInlineVerseLinks", link);

    const result = await seedHandler(fake.ctx, {
      confirmReplace: true,
      seed: 1,
    });

    expect(result).toMatchObject({
      cleanup: { notesDeleted: 1, linksDeleted: 2 },
    });
    expect(fake.get(noteId)).toBeNull();
    const links = [
      ...fake.rows("noteVerseLinks"),
      ...fake.rows("noteInlineVerseLinks"),
    ];
    expect(links.filter((row) => row.noteId === noteId)).toEqual([]);
    expect(fake.get(verseRefId)).toMatchObject({ book: "John", chapter: 3 });
  });
});
