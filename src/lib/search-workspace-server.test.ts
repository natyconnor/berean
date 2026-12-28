import { describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { QueryCtx } from "../../convex/_generated/server";
import { searchWorkspace } from "../../convex/notes";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER_ID = "users:u1" as Id<"users">;

const search = (
  searchWorkspace as unknown as {
    _handler: (
      ctx: QueryCtx,
      args: { tags: string[]; limit?: number },
    ) => Promise<{ content: string }[]>;
  }
)._handler;

/** Notes "0", "1", …, oldest first; `tagsOf` gives each one's tags. */
async function ctxWithNotes(count: number, tagsOf: (i: number) => string[]) {
  const fake = createFakeConvexCtx();
  fake.signIn(USER_ID);
  for (let i = 0; i < count; i++) {
    await fake.ctx.db.insert("notes", {
      userId: USER_ID,
      content: String(i),
      tags: tagsOf(i),
      createdAt: i,
      updatedAt: i,
    });
  }
  return fake.ctx;
}

describe("searchWorkspace by tag alone", () => {
  it("finds a tag used only on an old note", async () => {
    const ctx = await ctxWithNotes(600, (i) => (i === 3 ? ["hope"] : []));
    const found = await search(ctx, { tags: ["hope"], limit: 50 });
    expect(found.map((note) => note.content)).toEqual(["3"]);
  });

  it("returns the newest notes with the tag, up to the limit", async () => {
    const ctx = await ctxWithNotes(10, (i) => (i % 2 === 0 ? ["hope"] : []));
    const found = await search(ctx, { tags: ["hope"], limit: 3 });
    expect(found.map((note) => note.content)).toEqual(["8", "6", "4"]);
  });
});
