import type { WithoutSystemFields } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  aggregateReviewDays,
  countsTowardAccuracy,
  countsTowardActivity,
  mergeReviewDayAggregates,
  zonedDayStarts,
  type ReviewDayAggregate,
  type ReviewLogRow,
} from "../../src/lib/dashboard-buckets";
import { normalizeTimeZone, startOfZonedDay } from "../../src/lib/day-time";

/** Per-table cap on the log scan, the same as before passage tries counted. */
const MAX_REVIEW_ACTIVITY_ROWS = 5000;
const BACKFILL_WINDOW_DAYS = 366;
/** Convex `.unique()` throws if a race inserted two rows with the same key. */
const DUPLICATE_TAKE = 8;
/**
 * What the stored day totals count. A state built at an older version is not
 * backfilled, so `ensureReviewActivityDays` rebuilds it once.
 * 1 (absent): verse tries only. 2: passage tries too (#513).
 */
const REVIEW_ACTIVITY_DAYS_VERSION = 2;

function isCurrent(state: Doc<"userMemoryReviewDayState"> | null): boolean {
  return (
    state?.backfilled === true &&
    (state.version ?? 1) >= REVIEW_ACTIVITY_DAYS_VERSION
  );
}

async function loadDayStateRows(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
): Promise<Doc<"userMemoryReviewDayState">[]> {
  return await ctx.db
    .query("userMemoryReviewDayState")
    .withIndex("by_userId_timeZone", (q) =>
      q.eq("userId", userId).eq("timeZone", timeZone),
    )
    .take(DUPLICATE_TAKE);
}

async function loadDayState(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
): Promise<Doc<"userMemoryReviewDayState"> | null> {
  const rows = await loadDayStateRows(ctx, userId, timeZone);
  return rows[0] ?? null;
}

async function getOrCreateDayState(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
): Promise<Doc<"userMemoryReviewDayState">> {
  const rows = await loadDayStateRows(ctx, userId, timeZone);
  const first = rows[0];
  if (first) {
    for (const extra of rows.slice(1)) {
      await ctx.db.delete(extra._id);
    }
    return first;
  }
  const id = await ctx.db.insert("userMemoryReviewDayState", {
    userId,
    timeZone,
    backfilled: false,
    updatedAt: now,
  });
  const created = await ctx.db.get(id);
  if (!created) throw new Error("Failed to create review-day state");
  return created;
}

async function loadDayAggregates(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  windowStart: number,
): Promise<ReviewDayAggregate[]> {
  const rows = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) =>
      q
        .eq("userId", userId)
        .eq("timeZone", timeZone)
        .gte("dayStart", windowStart),
    )
    .collect();
  return mergeReviewDayAggregates(
    rows.map((row) => ({
      dayStart: row.dayStart,
      count: row.count,
      accuracySum: row.accuracySum,
      accuracyCount: row.accuracyCount,
    })),
  );
}

export async function isReviewActivityBackfilled(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
): Promise<boolean> {
  return isCurrent(await loadDayState(ctx, userId, timeZone));
}

export async function loadBackfilledReviewDays(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  windowStart: number,
): Promise<ReviewDayAggregate[] | null> {
  if (!(await isReviewActivityBackfilled(ctx, userId, timeZone))) return null;
  return await loadDayAggregates(ctx, userId, timeZone, windowStart);
}

async function replaceReviewDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  days: readonly ReviewDayAggregate[],
): Promise<void> {
  const existing = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) =>
      q.eq("userId", userId).eq("timeZone", timeZone),
    )
    .collect();
  for (const row of existing) {
    await ctx.db.delete(row._id);
  }
  for (const day of days) {
    await ctx.db.insert("userMemoryReviewDays", {
      userId,
      timeZone,
      dayStart: day.dayStart,
      count: day.count,
      accuracySum: day.accuracySum,
      accuracyCount: day.accuracyCount,
    });
  }
}

/**
 * Every log that can count toward activity since `windowStart`: verse tries,
 * and passage tries of every kind (activity only). Passage tries from before
 * a Start over still count, since Start over keeps them (#513 F9).
 */
export async function loadReviewActivityLogs(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  windowStart: number,
): Promise<ReviewLogRow[]> {
  const verseRows = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", windowStart),
    )
    .take(MAX_REVIEW_ACTIVITY_ROWS);
  const passageRows = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", windowStart),
    )
    .take(MAX_REVIEW_ACTIVITY_ROWS);
  return [
    ...verseRows.map((row) => ({
      createdAt: row.createdAt,
      accuracy: row.accuracy,
      mode: row.mode,
      stage: row.stage,
      ...(row.holdSchedule ? { holdSchedule: true } : {}),
    })),
    ...passageRows.map((row) => ({
      createdAt: row.createdAt,
      accuracy: row.accuracy,
      passage: true,
    })),
  ];
}

export async function rebuildReviewActivityDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
): Promise<void> {
  const tz = normalizeTimeZone(timeZone);
  const windowStart = zonedDayStarts(now, BACKFILL_WINDOW_DAYS, tz)[0];
  const logs = await loadReviewActivityLogs(ctx, userId, windowStart);
  const days = aggregateReviewDays(logs, now, BACKFILL_WINDOW_DAYS, tz);
  await replaceReviewDays(ctx, userId, tz, days);
}

export async function ensureReviewActivityDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
): Promise<void> {
  const tz = normalizeTimeZone(timeZone);
  const state = await getOrCreateDayState(ctx, userId, tz, now);
  if (isCurrent(state)) return;

  // Touch the state row first so a concurrent ensure / grade OCC-retries this
  // mutation and re-scans logs, instead of inserting a second state row.
  await ctx.db.patch(state._id, { updatedAt: now });
  await rebuildReviewActivityDays(ctx, userId, tz, now);
  await ctx.db.patch(state._id, {
    backfilled: true,
    version: REVIEW_ACTIVITY_DAYS_VERSION,
    updatedAt: now,
  });
}

async function loadDayRows(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  dayStart: number,
): Promise<Doc<"userMemoryReviewDays">[]> {
  return await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) =>
      q.eq("userId", userId).eq("timeZone", timeZone).eq("dayStart", dayStart),
    )
    .take(DUPLICATE_TAKE);
}

/**
 * Count one just-inserted log in its local day's running totals, the same way
 * {@link rebuildReviewActivityDays} counts it. Every verse and passage review
 * insert goes through here. Without a `timeZone` there is no day to count it
 * in, and the next rebuild picks it up.
 */
export async function countReviewForActivity(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string | undefined,
  log: ReviewLogRow,
): Promise<void> {
  if (!timeZone) return;
  const tz = normalizeTimeZone(timeZone);
  const state = await getOrCreateDayState(ctx, userId, tz, log.createdAt);
  if (!isCurrent(state)) {
    // Dashboard `ensureReviewActivityDays` rebuilds from logs. Patch the state
    // row so an in-flight backfill OCC-retries and includes this review.
    await ctx.db.patch(state._id, { updatedAt: log.createdAt });
    return;
  }

  const countDelta = countsTowardActivity(log) ? 1 : 0;
  const accuracyDelta = countsTowardAccuracy(log) ? log.accuracy : 0;
  const accuracyCountDelta = countsTowardAccuracy(log) ? 1 : 0;
  if (countDelta === 0 && accuracyCountDelta === 0) return;

  const dayStart = startOfZonedDay(log.createdAt, tz);
  const existingRows = await loadDayRows(ctx, userId, tz, dayStart);
  const existing = existingRows[0];
  if (existing) {
    let count = 0;
    let accuracySum = 0;
    let accuracyCount = 0;
    for (const row of existingRows) {
      count += row.count;
      accuracySum += row.accuracySum;
      accuracyCount += row.accuracyCount;
    }
    await ctx.db.patch(existing._id, {
      count: count + countDelta,
      accuracySum: accuracySum + accuracyDelta,
      accuracyCount: accuracyCount + accuracyCountDelta,
    });
    for (const extra of existingRows.slice(1)) {
      await ctx.db.delete(extra._id);
    }
    return;
  }
  await ctx.db.insert("userMemoryReviewDays", {
    userId,
    timeZone: tz,
    dayStart,
    count: countDelta,
    accuracySum: accuracyDelta,
    accuracyCount: accuracyCountDelta,
  });
}

/**
 * Insert one `verseMemoryReviews` row and count it in the per-day activity
 * totals. Every verse review insert goes through here.
 */
export async function insertVerseMemoryReview(
  ctx: MutationCtx,
  timeZone: string | undefined,
  row: WithoutSystemFields<Doc<"verseMemoryReviews">>,
): Promise<void> {
  await ctx.db.insert("verseMemoryReviews", row);
  await countReviewForActivity(ctx, row.userId, timeZone, {
    createdAt: row.createdAt,
    accuracy: row.accuracy,
    mode: row.mode,
    stage: row.stage,
    ...(row.holdSchedule ? { holdSchedule: true } : {}),
  });
}
