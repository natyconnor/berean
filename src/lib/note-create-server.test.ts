import { describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { createPlainTextNoteBody } from "../../convex/lib/noteContent";
import { create } from "../../convex/notes";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER = "users:u" as Id<"users">;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const createNote = (create as unknown as { _handler: Handler })._handler;

const john = { book: "John", chapter: 3, startVerse: 16, endVerse: 17 };

function signedInCtx() {
  const fake = createFakeConvexCtx();
  fake.signIn(USER);
  return fake;
}

const noteAt = (verseRef?: object) => ({
  body: createPlainTextNoteBody("typed"),
  tags: [],
  ...(verseRef ? { verseRef } : {}),
});

describe("notes.create", () => {
  it("links the note to its verses, reusing the verse ref", async () => {
    const fake = signedInCtx();
    const first = await createNote(fake.ctx, noteAt(john));
    const second = await createNote(fake.ctx, noteAt(john));

    const refs = fake.rows("verseRefs");
    expect(refs).toMatchObject([{ userId: USER, ...john }]);
    expect(fake.rows("noteVerseLinks")).toMatchObject([
      { userId: USER, noteId: first, verseRefId: refs[0]?._id },
      { userId: USER, noteId: second, verseRefId: refs[0]?._id },
    ]);
  });

  it("keeps a whole-chapter note apart from verse 1", async () => {
    const fake = signedInCtx();
    const verseOne = { ...john, startVerse: 1, endVerse: 1 };
    await createNote(fake.ctx, noteAt(verseOne));
    await createNote(fake.ctx, noteAt({ ...verseOne, scope: "chapter" }));

    expect(fake.rows("verseRefs").map((ref) => ref.scope)).toEqual([
      undefined,
      "chapter",
    ]);
  });

  it("rejects verses that don't exist", async () => {
    const fake = signedInCtx();
    await expect(
      createNote(fake.ctx, noteAt({ ...john, endVerse: 99 })),
    ).rejects.toThrow(/Invalid verse reference/);
  });

  it("still saves without verses, for tabs that link them after", async () => {
    const fake = signedInCtx();
    await createNote(fake.ctx, noteAt());
    expect(fake.rows("notes")).toHaveLength(1);
    expect(fake.rows("noteVerseLinks")).toEqual([]);
  });
});
