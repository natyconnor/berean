import { expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { listMine, resolveScope } from "../../convex/studySessions";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER_ID = "users:u1" as Id<"users">;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;

function handlerOf(fn: unknown): Handler {
  return (fn as { _handler: Handler })._handler;
}

it("keeps a whole-chapter note apart from a note on verse 1", async () => {
  const fake = createFakeConvexCtx();
  fake.signIn(USER_ID);
  const { db } = fake.ctx;
  const verse1 = { book: "Romans", chapter: 8, startVerse: 1, endVerse: 1 };
  const chapter = { ...verse1, scope: "chapter" as const };
  for (const ref of [verse1, chapter]) {
    const verseRefId = await db.insert("verseRefs", {
      userId: USER_ID,
      ...ref,
    });
    const noteId = await db.insert("notes", {
      userId: USER_ID,
      content: "A note",
      tags: [],
      createdAt: 1,
      updatedAt: 1,
    });
    await db.insert("noteVerseLinks", { userId: USER_ID, noteId, verseRefId });
  }
  const id = await db.insert("studySessions", {
    userId: USER_ID,
    scope: { books: ["Romans"], tags: [], tagMatchMode: "any" },
    createdAt: 1,
    lastOpenedAt: 1,
  });

  await expect(
    handlerOf(resolveScope)(fake.ctx, { id }),
  ).resolves.toMatchObject({
    notes: [{ refs: [verse1] }, { refs: [chapter] }],
    teachPassagesCount: 2,
  });
  await expect(
    handlerOf(listMine)(fake.ctx, {
      paginationOpts: { numItems: 10, cursor: null },
    }),
  ).resolves.toMatchObject({ page: [{ teachPassagesCount: 2 }] });
});
