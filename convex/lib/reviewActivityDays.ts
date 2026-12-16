import type { WithoutSystemFields } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  mergeReviewDayAggregates,
  type ReviewDayAggregate,
  type ReviewLogRow,
} from "../../src/lib/dashboard-buckets";
import { countPracticeDay } from "./dayStamp";

/** Per-table cap on the dashboard's log scan while the day totals aren't built. */
const MAX_REVIEW_ACTIVITY_ROWS = 5000;
/** Convex `.unique()` throws if a race inserted two rows with the same key. */
const DUPLICATE_TAKE = 8;
/**
 * What the stored day totals count. A state built at an older version is not
 * current, so Progress falls back to logs until the practice-days backfill
 * finishes.
 * 1 (absent): verse tries only. 2: passage tries too (#513).
 */
const REVIEW_ACTIVITY_DAYS_VERSION = 2;

type DayState = Doc<"userMemoryReviewDayState">;

/** Complete per-zone totals: passage-aware and not mid-recount. */
export function isCurrent(
  state: Pick<DayState, "backfilled" | "version"> | null,
): boolean {
  return (
    state?.backfilled === true &&
    (state.version ?? 1) >= REVIEW_ACTIVITY_DAYS_VERSION
  );
}

async function loadDayState(
  ctx: QueryCtx | MutationCtx,
  userId: DayState["userId"],
  timeZone: string,
): Promise<DayState | null> {
  const rows = await ctx.db
    .query("userMemoryReviewDayState")
    .withIndex("by_userId_timeZone", (q) =>
      q.eq("userId", userId).eq("timeZone", timeZone),
    )
    .take(DUPLICATE_TAKE);
  return rows[0] ?? null;
}

async function loadDayAggregates(
  ctx: QueryCtx | MutationCtx,
  userId: DayState["userId"],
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

/** The stored day totals, or null while they aren't built for this zone. */
export async function loadBackfilledReviewDays(
  ctx: QueryCtx | MutationCtx,
  userId: DayState["userId"],
  timeZone: string,
  windowStart: number,
): Promise<ReviewDayAggregate[] | null> {
  if (!isCurrent(await loadDayState(ctx, userId, timeZone))) return null;
  return await loadDayAggregates(ctx, userId, timeZone, windowStart);
}

function verseLog(
  row: Pick<
    Doc<"verseMemoryReviews">,
    "createdAt" | "accuracy" | "mode" | "stage" | "holdSchedule"
  >,
): ReviewLogRow {
  return {
    createdAt: row.createdAt,
    accuracy: row.accuracy,
    mode: row.mode,
    stage: row.stage,
    ...(row.holdSchedule ? { holdSchedule: true } : {}),
  };
}

/**
 * Every kind of passage try counts as practice, never toward accuracy.
 * Tries from before a Start over still count, since Start over keeps them.
 */
export function passageLog(
  row: Pick<Doc<"passageReviews">, "createdAt" | "accuracy">,
): ReviewLogRow {
  return { createdAt: row.createdAt, accuracy: row.accuracy, passage: true };
}

/**
 * Up to {@link MAX_REVIEW_ACTIVITY_ROWS} logs per table since `windowStart`,
 * for the dashboard while the day totals aren't built. Not exact for a very
 * heavy account, and only until the practice-days backfill finishes.
 */
export async function loadReviewActivityLogs(
  ctx: QueryCtx,
  userId: DayState["userId"],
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
  return [...verseRows.map(verseLog), ...passageRows.map(passageLog)];
}

/**
 * Insert one `verseMemoryReviews` row and count it in the per-person day
 * totals. Every verse review insert goes through here.
 */
export async function insertVerseMemoryReview(
  ctx: MutationCtx,
  _timeZone: string | undefined,
  row: WithoutSystemFields<Doc<"verseMemoryReviews">>,
): Promise<void> {
  await ctx.db.insert("verseMemoryReviews", row);
  if (row.localDate) {
    await countPracticeDay(ctx, row.userId, row.localDate, verseLog(row));
  }
}
