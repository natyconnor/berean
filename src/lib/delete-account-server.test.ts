import { authTables } from "@convex-dev/auth/server";
import { describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { deleteAllDataForUser } from "../../convex/lib/deleteAccount";
import { ensureNoteMilestones } from "../../convex/onboarding";
import schema from "../../convex/schema";
import { checkIn } from "../../convex/serverClock";
import { deleteMyAccount } from "../../convex/users";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";

type AnyValidator = {
  kind: string;
  fields?: Record<string, unknown>;
  members?: AnyValidator[];
};

function hasUserIdField(validator: AnyValidator): boolean {
  if (validator.kind === "object") return "userId" in (validator.fields ?? {});
  if (validator.kind === "union") {
    return (validator.members ?? []).some(hasUserIdField);
  }
  return false;
}

/** Every table whose documents carry a `userId`, read from the live schema. */
const USER_OWNED_TABLES = Object.entries(schema.tables)
  .filter(([, table]) => hasUserIdField(table.validator))
  .map(([name]) => name)
  .sort();

describe("deleteAllDataForUser", () => {
  it("finds the user-owned tables in the schema", () => {
    // Guards the sweep below against a schema-shape change that finds nothing.
    expect(USER_OWNED_TABLES).toEqual(
      expect.arrayContaining([
        "notes",
        "verseMemory",
        "heldVerseAttempts",
        "studySessions",
        "feedbackReports",
        "authAccounts",
        "authSessions",
      ]),
    );
  });

  it.each(USER_OWNED_TABLES)(
    "deletes the user's %s rows and leaves other users' rows",
    async (tableName) => {
      const { ctx, rows } = createFakeConvexCtx();
      // Rows only need a userId here, whatever the table's full shape.
      const db = ctx.db as unknown as {
        insert: (table: string, doc: object) => Promise<string>;
      };
      const insert = (table: string, doc: object) => db.insert(table, doc);
      const user = (await insert("users", {})) as Id<"users">;
      const other = (await insert("users", {})) as Id<"users">;
      await insert(tableName, { userId: user });
      await insert(tableName, { userId: other });

      await deleteAllDataForUser(ctx, user);

      expect(rows(tableName).map((row) => row.userId)).toEqual([other]);
      expect(rows("users").map((row) => row._id)).toEqual([other]);
    },
  );

  it("deletes a feedback report's screenshot from storage", async () => {
    const { ctx, deletedStorage } = createFakeConvexCtx();
    const user = await ctx.db.insert("users", {});
    await ctx.db.insert("feedbackReports", {
      userId: user,
      kind: "bug",
      description: "Broken",
      createdAt: 1,
      screenshotId: "_storage:shot" as Id<"_storage">,
    });
    await ctx.db.insert("feedbackReports", {
      userId: user,
      kind: "feature",
      description: "No screenshot",
      createdAt: 2,
    });

    await deleteAllDataForUser(ctx, user);

    expect(deletedStorage).toEqual(["_storage:shot"]);
  });
});

describe("sign-in verifiers", () => {
  it("deletes the account's own and leaves everyone else's", async () => {
    const { ctx, rows } = createFakeConvexCtx();
    const user = await ctx.db.insert("users", {});
    const other = await ctx.db.insert("users", {});
    const sessionFor = (userId: Id<"users">) =>
      ctx.db.insert("authSessions", { userId, expirationTime: 1 });
    const mine = [await sessionFor(user), await sessionFor(user)];
    const theirs = await sessionFor(other);
    for (const sessionId of [...mine, theirs, undefined]) {
      await ctx.db.insert("authVerifiers", { sessionId });
    }

    await deleteAllDataForUser(ctx, user);

    // The last one is a sign-in someone started and never finished.
    expect(rows("authVerifiers").map((row) => row.sessionId)).toEqual([
      theirs,
      undefined,
    ]);
  });

  it("keeps Convex Auth's own fields and indexes on the table", () => {
    const describeTable = (table: {
      validator: unknown;
      " indexes"(): { indexDescriptor: string; fields: string[] }[];
    }) => ({
      validator: JSON.stringify(table.validator),
      indexes: table[" indexes"](),
    });
    const ours = describeTable(schema.tables.authVerifiers);
    const theirs = describeTable(authTables.authVerifiers);
    expect(ours.validator).toBe(theirs.validator);
    expect(ours.indexes).toEqual(expect.arrayContaining(theirs.indexes));
  });
});

describe("a sign-in token that outlives its account", () => {
  type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
  const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;

  it.each([
    [
      "ensureNoteMilestones",
      ensureNoteMilestones,
      {},
      ["userOnboardingMilestones"],
    ],
    [
      "checkIn",
      checkIn,
      { deviceId: "tab-2", timeZone: "UTC" },
      ["userTimeState", "deviceCheckIns"],
    ],
  ])("can't write rows through %s", async (_name, mutation, args, tables) => {
    const { ctx, rows, signIn } = createFakeConvexCtx();
    signIn("users:gone");
    const call = () => handlerOf(mutation)(ctx, args);
    const written = () => tables.map((table) => rows(table).length);

    // While the account exists, the same call does write.
    await call();
    expect(written()).toEqual(tables.map(() => 1));

    await handlerOf(deleteMyAccount)(ctx, {});
    await expect(call()).rejects.toThrow("User not found");
    expect(written()).toEqual(tables.map(() => 0));
  });
});
