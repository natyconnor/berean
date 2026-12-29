import { expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { clearStudySessions } from "../../convex/migrations";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

const USER_ID = "users:u1" as Id<"users">;

const clear = (
  clearStudySessions as unknown as {
    _handler: (ctx: MutationCtx, args: object) => Promise<unknown>;
  }
)._handler;

it("deletes every Study session over several batches, and nothing else", async () => {
  const { ctx, rows, scheduled } = createFakeConvexCtx();
  for (let index = 0; index < 250; index += 1) {
    await ctx.db.insert("studySessions", {
      userId: USER_ID,
      scope: { books: ["Romans"], tags: [], tagMatchMode: "any" },
      createdAt: index,
      lastOpenedAt: index,
    });
  }
  await ctx.db.insert("notes", {
    userId: USER_ID,
    content: "Written on a Teach card",
    tags: [],
    createdAt: 1,
    updatedAt: 1,
  });

  await expect(clear(ctx, {})).resolves.toEqual({
    deleted: 200,
    isDone: false,
  });
  expect(scheduled).toHaveLength(1);
  await expect(clear(ctx, {})).resolves.toEqual({ deleted: 50, isDone: true });
  expect(scheduled).toHaveLength(1);
  expect(rows("studySessions")).toEqual([]);
  expect(rows("notes")).toHaveLength(1);
});
