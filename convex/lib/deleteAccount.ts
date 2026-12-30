import { getDocumentSize } from "convex/values";

import type { Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";

/**
 * Deleting an account takes two steps, because one mutation can only write
 * 16,000 documents and a few years of practice is more than that:
 *
 * 1. `closeAccount` removes the profile and every way to sign in. From then on
 *    `getCurrentUserId` throws, so nothing new is saved for this user.
 * 2. `deleteUserDataBatch` removes what they saved, a batch at a time.
 */

export const DELETE_BATCH_SIZE = 100;

/**
 * A batch also stops once it has deleted this much. A transaction can read
 * 16 MiB, and deleting a row reads it a second time, so this many bytes plus
 * one more row of 1 MiB (the largest Convex stores) count as at most 10 MiB.
 */
const DELETE_BATCH_BYTES = 4 * 1024 * 1024;

function byUserId(
  table:
    | "feedbackReports"
    | "heldPassageAttempts"
    | "heldVerseAttempts"
    | "noteDraftDeletions"
    | "noteDrafts"
    | "noteInlineVerseLinks"
    | "noteVerseLinks"
    | "notes"
    | "passageMemory"
    | "passageMemoryDue"
    | "savedVerses"
    | "userFeatureHints"
    | "userMemoryStats"
    | "userOnboardingMilestones"
    | "userPassageDueState"
    | "userSettings"
    | "userTags"
    | "userTimeState"
    | "userYearInReview"
    | "verseLinks"
    | "verseRefs",
) {
  return (db: DatabaseReader, userId: Id<"users">) =>
    db.query(table).withIndex("by_userId", (q) => q.eq("userId", userId));
}

/**
 * Every table a user's rows live in, in the order they are emptied. Held tries
 * go first: their backstop job would otherwise turn one into a new review. A
 * row goes before the rows it points to, so a query that is still open never
 * meets a link to something missing.
 */
const USER_ROWS = [
  byUserId("heldVerseAttempts"),
  byUserId("heldPassageAttempts"),
  byUserId("noteInlineVerseLinks"),
  byUserId("noteVerseLinks"),
  byUserId("verseLinks"),
  byUserId("noteDrafts"),
  byUserId("noteDraftDeletions"),
  byUserId("notes"),
  (db, userId) =>
    db
      .query("highlights")
      .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId)),
  byUserId("savedVerses"),
  (db, userId) =>
    db
      .query("verseMemoryReviews")
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("passageReviews")
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("verseMemory")
      .withIndex("by_userId_dueAt", (q) => q.eq("userId", userId)),
  byUserId("passageMemoryDue"),
  byUserId("passageMemory"),
  (db, userId) =>
    db
      .query("packVerses")
      .withIndex("by_userId_packId_order", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("packs")
      .withIndex("by_userId_lastOpenedAt", (q) => q.eq("userId", userId)),
  byUserId("verseRefs"),
  byUserId("userTimeState"),
  (db, userId) =>
    db
      .query("userPracticeDays")
      .withIndex("by_userId_localDate", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("deviceCheckIns")
      .withIndex("by_userId_deviceId", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("adminDailyVisits")
      .withIndex("by_userId_day", (q) => q.eq("userId", userId)),
  (db, userId) =>
    db
      .query("userYearStats")
      .withIndex("by_userId_year", (q) => q.eq("userId", userId)),
  byUserId("userYearInReview"),
  byUserId("userPassageDueState"),
  byUserId("userMemoryStats"),
  byUserId("userTags"),
  byUserId("userFeatureHints"),
  byUserId("userOnboardingMilestones"),
  byUserId("userSettings"),
  byUserId("feedbackReports"),
] satisfies ((db: DatabaseReader, userId: Id<"users">) => unknown)[];

/** Convex Auth rows that name a session, not a user. */
const SESSION_ROWS = [
  (db, sessionId) =>
    db
      .query("authVerifiers")
      .withIndex("sessionId", (q) => q.eq("sessionId", sessionId)),
  (db, sessionId) =>
    db
      .query("authRefreshTokens")
      .withIndex("sessionId", (q) => q.eq("sessionId", sessionId)),
] satisfies ((db: DatabaseReader, sessionId: Id<"authSessions">) => unknown)[];

/**
 * Deletes the profile, sign-in methods and sessions. Returns the session ids,
 * which `deleteUserDataBatch` needs to find the rows they leave behind.
 * Call only from a mutation that has verified the acting user is `userId`.
 */
export async function closeAccount(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Id<"authSessions">[]> {
  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .collect();
  for (const session of sessions) await ctx.db.delete(session._id);

  const accounts = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
    .collect();
  for (const account of accounts) {
    const codes = await ctx.db
      .query("authVerificationCodes")
      .withIndex("accountId", (q) => q.eq("accountId", account._id))
      .collect();
    for (const code of codes) await ctx.db.delete(code._id);
    await ctx.db.delete(account._id);
  }

  await ctx.db.delete(userId);
  return sessions.map((session) => session._id);
}

/**
 * Deletes a closed account's rows until the batch reaches `DELETE_BATCH_SIZE`
 * or `DELETE_BATCH_BYTES`. True once nothing is left. Rows are read one at a
 * time, since the rows after the last one deleted would count as read too.
 */
export async function deleteUserDataBatch(
  ctx: MutationCtx,
  userId: Id<"users">,
  sessionIds: readonly Id<"authSessions">[],
): Promise<boolean> {
  let rowsLeft = DELETE_BATCH_SIZE;
  let bytesLeft = DELETE_BATCH_BYTES;

  /** Counts a deleted row. True once the batch is full. */
  function fillsBatch(row: Parameters<typeof getDocumentSize>[0]): boolean {
    rowsLeft -= 1;
    bytesLeft -= getDocumentSize(row);
    return rowsLeft <= 0 || bytesLeft <= 0;
  }

  for await (const row of ctx.db.query("adminDailyStats")) {
    const activeUserIds = row.activeUserIds.filter((id) => id !== userId);
    const practiceUserIds = row.practiceUserIds.filter((id) => id !== userId);
    const visitorUserIds = row.visitorUserIds?.filter((id) => id !== userId);
    const visitorsChanged =
      row.visitorUserIds !== undefined &&
      visitorUserIds?.length !== row.visitorUserIds.length;
    if (
      activeUserIds.length === row.activeUserIds.length &&
      practiceUserIds.length === row.practiceUserIds.length &&
      !visitorsChanged
    ) {
      continue;
    }
    await ctx.db.patch(row._id, {
      activeUserIds,
      practiceUserIds,
      ...(row.visitorUserIds !== undefined ? { visitorUserIds } : {}),
    });
    if (fillsBatch(row)) return false;
  }

  for (const rowsOf of USER_ROWS) {
    for await (const row of rowsOf(ctx.db, userId)) {
      if ("screenshotId" in row && row.screenshotId !== undefined) {
        await ctx.storage.delete(row.screenshotId);
      }
      await ctx.db.delete(row._id);
      if (fillsBatch(row)) return false;
    }
  }

  for (const sessionId of sessionIds) {
    for (const rowsOf of SESSION_ROWS) {
      for await (const row of rowsOf(ctx.db, sessionId)) {
        await ctx.db.delete(row._id);
        if (fillsBatch(row)) return false;
      }
    }
  }

  return true;
}
