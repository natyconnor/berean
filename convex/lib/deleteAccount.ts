import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** Tables emptied through their `by_userId` index. */
const BY_USER_ID_TABLES = [
  "noteInlineVerseLinks",
  "noteVerseLinks",
  "verseLinks",
  "noteDrafts",
  "noteDraftDeletions",
  "notes",
  "savedVerses",
  "heldVerseAttempts",
  "heldPassageAttempts",
  "passageMemory",
  "passageMemoryDue",
  "userPassageDueState",
  "userTimeState",
  "verseRefs",
  "userTags",
  "userFeatureHints",
  "userSettings",
  "userOnboardingMilestones",
  "userMemoryStats",
  "userYearInReview",
] as const;

/**
 * Permanently removes all app data and Convex Auth records for a user.
 * Call only from a mutation that has verified the acting user is `userId`.
 */
export async function deleteAllDataForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  for (const table of BY_USER_ID_TABLES) {
    for (const row of await ctx.db
      .query(table)
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()) {
      await ctx.db.delete(row._id);
    }
  }

  for (const row of await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_dueAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("userPracticeDays")
    .withIndex("by_userId_localDate", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("deviceCheckIns")
    .withIndex("by_userId_deviceId", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("highlights")
    .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("packVerses")
    .withIndex("by_userId_packId_order", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("packs")
    .withIndex("by_userId_lastOpenedAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("studySessions")
    .withIndex("by_userId_lastOpenedAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("userYearStats")
    .withIndex("by_userId_year", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  for (const row of await ctx.db
    .query("feedbackReports")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    if (row.screenshotId !== undefined) {
      await ctx.storage.delete(row.screenshotId);
    }
    await ctx.db.delete(row._id);
  }

  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .collect();

  const sessionIds = new Set(sessions.map((s) => s._id));
  if (sessionIds.size > 0) {
    for (const verifier of await ctx.db.query("authVerifiers").collect()) {
      if (
        verifier.sessionId !== undefined &&
        sessionIds.has(verifier.sessionId)
      ) {
        await ctx.db.delete(verifier._id);
      }
    }
  }

  for (const session of sessions) {
    await ctx.db.delete(session._id);
    const refreshTokens = await ctx.db
      .query("authRefreshTokens")
      .withIndex("sessionIdAndParentRefreshTokenId", (q) =>
        q.eq("sessionId", session._id),
      )
      .collect();
    for (const rt of refreshTokens) {
      await ctx.db.delete(rt._id);
    }
  }

  const accounts = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
    .collect();

  for (const account of accounts) {
    const codes = await ctx.db
      .query("authVerificationCodes")
      .withIndex("accountId", (q) => q.eq("accountId", account._id))
      .collect();
    for (const code of codes) {
      await ctx.db.delete(code._id);
    }
    await ctx.db.delete(account._id);
  }

  await ctx.db.delete(userId);
}
