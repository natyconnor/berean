import { authTables } from "@convex-dev/auth/server";
import { getFunctionName } from "convex/server";
import { describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import { DELETE_BATCH_SIZE } from "../../convex/lib/deleteAccount";
import { ensureNoteMilestones } from "../../convex/onboarding";
import schema from "../../convex/schema";
import { checkIn } from "../../convex/serverClock";
import { deleteMyAccount, deleteUserData } from "../../convex/users";
import {
  createFakeConvexCtx,
  handlerOf,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";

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

/** Inserts a row without its table's other required fields. */
function insertRow(
  fake: FakeConvexCtx,
  table: string,
  doc: object,
): Promise<string> {
  const db = fake.ctx.db as unknown as {
    insert: (table: string, doc: object) => Promise<string>;
  };
  return db.insert(table, doc);
}

async function insertUser(fake: FakeConvexCtx): Promise<Id<"users">> {
  return (await insertRow(fake, "users", {})) as Id<"users">;
}

/** Runs the scheduled batches in order. Returns how many there were. */
async function runBatches(fake: FakeConvexCtx): Promise<number> {
  let count = 0;
  for (let job = fake.scheduled.shift(); job; job = fake.scheduled.shift()) {
    const [, ref, args] = job;
    expect(getFunctionName(ref as never)).toBe("users:deleteUserData");
    await handlerOf(deleteUserData)(fake.ctx, args as object);
    count += 1;
  }
  return count;
}

async function deleteAccount(
  fake: FakeConvexCtx,
  userId: Id<"users">,
): Promise<number> {
  fake.signIn(userId);
  await handlerOf(deleteMyAccount)(fake.ctx, {});
  return await runBatches(fake);
}

describe("deleting an account", () => {
  it("finds the user-owned tables in the schema", () => {
    // Guards the sweep below against a schema-shape change that finds nothing.
    expect(USER_OWNED_TABLES).toEqual(
      expect.arrayContaining([
        "notes",
        "verseMemory",
        "heldVerseAttempts",
        "feedbackReports",
        "authAccounts",
        "authSessions",
      ]),
    );
  });

  it.each(USER_OWNED_TABLES)(
    "deletes the user's %s rows and leaves other users' rows",
    async (tableName) => {
      const fake = createFakeConvexCtx();
      const user = await insertUser(fake);
      const other = await insertUser(fake);
      await insertRow(fake, tableName, { userId: user });
      await insertRow(fake, tableName, { userId: other });

      await deleteAccount(fake, user);

      expect(fake.rows(tableName).map((row) => row.userId)).toEqual([other]);
      expect(fake.rows("users").map((row) => row._id)).toEqual([other]);
    },
  );

  it("removes the profile and sign-ins before any batch runs", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake);
    await insertRow(fake, "authSessions", { userId: user });
    const account = await insertRow(fake, "authAccounts", { userId: user });
    await insertRow(fake, "authVerificationCodes", { accountId: account });
    await insertRow(fake, "notes", { userId: user });

    fake.signIn(user);
    await handlerOf(deleteMyAccount)(fake.ctx, {});

    for (const table of [
      "users",
      "authSessions",
      "authAccounts",
      "authVerificationCodes",
    ]) {
      expect(fake.rows(table)).toEqual([]);
    }
    expect(fake.rows("notes")).toHaveLength(1);
    expect(fake.scheduled).toHaveLength(1);
  });

  it("clears more rows than one batch holds, across tables", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake);
    const session = await insertRow(fake, "authSessions", { userId: user });
    const perTable = DELETE_BATCH_SIZE + 1;
    for (let i = 0; i < perTable; i += 1) {
      await insertRow(fake, "notes", { userId: user });
      await insertRow(fake, "verseMemoryReviews", { userId: user });
      await insertRow(fake, "authRefreshTokens", { sessionId: session });
    }

    const batches = await deleteAccount(fake, user);

    expect(batches).toBe(4);
    for (const table of ["notes", "verseMemoryReviews", "authRefreshTokens"]) {
      expect(fake.rows(table)).toEqual([]);
    }
  });

  it("stops each batch well under Convex's read limit when rows are huge", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake);
    // Close to 1 MiB, the largest row Convex stores.
    const huge = "x".repeat(1_040_000);
    for (let i = 0; i < 9; i += 1) {
      await insertRow(fake, "notes", { userId: user, content: huge });
      await insertRow(fake, "feedbackReports", {
        userId: user,
        logsText: huge,
      });
    }
    await insertRow(fake, "userTags", { userId: user });
    const rowsLeft = () =>
      ["notes", "feedbackReports", "userTags"].flatMap(fake.rows).length;

    fake.signIn(user);
    await handlerOf(deleteMyAccount)(fake.ctx, {});
    while (fake.scheduled.length > 0) {
      const before = rowsLeft();
      const [, , args] = fake.scheduled.shift() ?? [];
      await handlerOf(deleteUserData)(fake.ctx, args as object);
      const deleted = before - rowsLeft();
      // Every batch but one that only finds nothing left makes progress.
      if (before > 0) expect(deleted).toBeGreaterThan(0);
      // Reading a row and deleting it each count its size.
      expect(deleted * 2 * huge.length).toBeLessThan(12 * 1024 * 1024);
    }

    expect(rowsLeft()).toBe(0);
  });

  it("deletes a feedback report's screenshot from storage", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake);
    await insertRow(fake, "feedbackReports", {
      userId: user,
      screenshotId: "_storage:shot",
    });
    await insertRow(fake, "feedbackReports", { userId: user });

    await deleteAccount(fake, user);

    expect(fake.deletedStorage).toEqual(["_storage:shot"]);
  });
});

describe("rows that name a session", () => {
  it.each(["authVerifiers", "authRefreshTokens"])(
    "deletes the account's own %s and leaves everyone else's",
    async (tableName) => {
      const fake = createFakeConvexCtx();
      const user = await insertUser(fake);
      const other = await insertUser(fake);
      const sessionFor = (userId: Id<"users">) =>
        insertRow(fake, "authSessions", { userId });
      const mine = [await sessionFor(user), await sessionFor(user)];
      const theirs = await sessionFor(other);
      // A verifier has no session until the sign-in it belongs to finishes.
      for (const sessionId of [...mine, theirs, undefined]) {
        await insertRow(fake, tableName, { sessionId });
      }

      await deleteAccount(fake, user);

      expect(fake.rows(tableName).map((row) => row.sessionId)).toEqual([
        theirs,
        undefined,
      ]);
    },
  );

  it("keeps Convex Auth's own fields and indexes on the verifiers table", () => {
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
    const fake = createFakeConvexCtx();
    fake.signIn("users:gone");
    const call = () => handlerOf(mutation)(fake.ctx, args);
    const written = () => tables.map((table) => fake.rows(table).length);

    // While the account exists, the same call does write.
    await call();
    expect(written()).toEqual(tables.map(() => 1));

    await handlerOf(deleteMyAccount)(fake.ctx, {});
    // The batches have not run yet, and the call is already refused.
    await expect(call()).rejects.toThrow("User not found");
    await runBatches(fake);
    expect(written()).toEqual(tables.map(() => 0));
  });
});
