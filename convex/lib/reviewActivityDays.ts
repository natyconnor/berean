import type { FunctionReference, WithoutSystemFields } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  countsTowardAccuracy,
  countsTowardActivity,
  mergeReviewDayAggregates,
  zonedDayStarts,
  type ReviewDayAggregate,
  type ReviewLogRow,
} from "../../src/lib/dashboard-buckets";
import { normalizeTimeZone, startOfZonedDay } from "../../src/lib/day-time";
import { countPracticeDay } from "./dayStamp";

/** Per-table cap on the dashboard's log scan while the day totals aren't built. */
const MAX_REVIEW_ACTIVITY_ROWS = 5000;
const BACKFILL_WINDOW_DAYS = 366;
/** Log rows a recount step reads, well under Convex's per-transaction limits. */
const RECOUNT_BATCH = 1000;
/** A recount that hasn't finished by then is restarted by the next ensure. */
const RECOUNT_STALE_MS = 10 * 60 * 1000;
/** Convex `.unique()` throws if a race inserted two rows with the same key. */
const DUPLICATE_TAKE = 8;
/**
 * What the stored day totals count. A state built at an older version is not
 * backfilled, so `ensureReviewActivityDays` recounts it once.
 * 1 (absent): verse tries only. 2: passage tries too (#513).
 */
const REVIEW_ACTIVITY_DAYS_VERSION = 2;

type DayState = Doc<"userMemoryReviewDayState">;
type Recount = NonNullable<DayState["recount"]>;
type LogTable = Recount["table"];

/** The internal mutation that runs the next recount step. */
export type RecountStepRef = FunctionReference<
  "mutation",
  "internal",
  { userId: Id<"users">; timeZone: string; startedAt: number },
  null
>;

/** Complete per-zone totals: passage-aware and not mid-recount. */
export function isCurrent(
  state: Pick<DayState, "backfilled" | "version"> | null,
): boolean {
  return (
    state?.backfilled === true &&
    (state.version ?? 1) >= REVIEW_ACTIVITY_DAYS_VERSION
  );
}

async function loadDayStateRows(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  timeZone: string,
): Promise<DayState[]> {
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
): Promise<DayState | null> {
  const rows = await loadDayStateRows(ctx, userId, timeZone);
  return rows[0] ?? null;
}

async function getOrCreateDayState(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
): Promise<DayState> {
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

/** The stored day totals, or null while they aren't built for this zone. */
export async function loadBackfilledReviewDays(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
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
 * heavy account, and only until the recount finishes.
 */
export async function loadReviewActivityLogs(
  ctx: QueryCtx,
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
  return [...verseRows.map(verseLog), ...passageRows.map(passageLog)];
}

/** Add counted logs to their local days' totals. Both writers use this. */
async function addLogsToDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  logs: readonly ReviewLogRow[],
): Promise<void> {
  const byDay = new Map<number, ReviewDayAggregate>();
  for (const log of logs) {
    const counted = countsTowardActivity(log);
    const accurate = countsTowardAccuracy(log);
    if (!counted && !accurate) continue;
    const dayStart = startOfZonedDay(log.createdAt, timeZone);
    const day = byDay.get(dayStart) ?? {
      dayStart,
      count: 0,
      accuracySum: 0,
      accuracyCount: 0,
    };
    if (counted) day.count += 1;
    if (accurate) {
      day.accuracySum += log.accuracy;
      day.accuracyCount += 1;
    }
    byDay.set(dayStart, day);
  }
  for (const day of byDay.values()) {
    await addToDay(ctx, userId, timeZone, day);
  }
}

async function addToDay(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  delta: ReviewDayAggregate,
): Promise<void> {
  const rows = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) =>
      q
        .eq("userId", userId)
        .eq("timeZone", timeZone)
        .eq("dayStart", delta.dayStart),
    )
    .take(DUPLICATE_TAKE);
  const [first, ...extras] = rows;
  if (!first) {
    await ctx.db.insert("userMemoryReviewDays", {
      userId,
      timeZone,
      ...delta,
    });
    return;
  }
  // Fold duplicates from a concurrent first insert into the first row.
  let count = delta.count;
  let accuracySum = delta.accuracySum;
  let accuracyCount = delta.accuracyCount;
  for (const row of rows) {
    count += row.count;
    accuracySum += row.accuracySum;
    accuracyCount += row.accuracyCount;
  }
  await ctx.db.patch(first._id, { count, accuracySum, accuracyCount });
  for (const extra of extras) {
    await ctx.db.delete(extra._id);
  }
}

async function deleteReviewDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
): Promise<void> {
  const rows = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) =>
      q.eq("userId", userId).eq("timeZone", timeZone),
    )
    .collect();
  for (const row of rows) {
    await ctx.db.delete(row._id);
  }
}

/**
 * Build this zone's day totals when they are missing or at an older version:
 * clear them and recount every log of the last {@link BACKFILL_WINDOW_DAYS}
 * days, one batch per step, with no cap. The first step runs here; the rest
 * run as `nextStep`, one after another. Idempotent while a recount runs.
 */
export async function ensureReviewActivityDays(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
  nextStep: RecountStepRef,
): Promise<void> {
  const tz = normalizeTimeZone(timeZone);
  const state = await getOrCreateDayState(ctx, userId, tz, now);
  if (isCurrent(state)) return;
  if (state.recount && now - state.recount.startedAt < RECOUNT_STALE_MS) {
    return;
  }

  // A stale recount's next step sees a different `startedAt` and stops.
  await deleteReviewDays(ctx, userId, tz);
  await ctx.db.patch(state._id, {
    backfilled: false,
    recount: { startedAt: now, table: "verseMemoryReviews", cursor: null },
    updatedAt: now,
  });
  await runRecountStep(ctx, userId, tz, now, nextStep);
}

/** One recount step, then schedule the next while logs remain. */
export async function runRecountStep(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  startedAt: number,
  nextStep: RecountStepRef,
): Promise<void> {
  if (await recountStep(ctx, userId, timeZone, startedAt)) {
    await ctx.scheduler.runAfter(0, nextStep, { userId, timeZone, startedAt });
  }
}

async function logPage(
  ctx: MutationCtx,
  table: LogTable,
  userId: Id<"users">,
  windowStart: number,
  cursor: string | null,
): Promise<{ logs: ReviewLogRow[]; isDone: boolean; continueCursor: string }> {
  // Convex allows one paginated query per function, so a step reads one table.
  const paginationOpts = { numItems: RECOUNT_BATCH, cursor };
  if (table === "verseMemoryReviews") {
    const result = await ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_userId_createdAt", (q) =>
        q.eq("userId", userId).gte("createdAt", windowStart),
      )
      .paginate(paginationOpts);
    const { isDone, continueCursor } = result;
    return { logs: result.page.map(verseLog), isDone, continueCursor };
  }
  const result = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", windowStart),
    )
    .paginate(paginationOpts);
  const { isDone, continueCursor } = result;
  return { logs: result.page.map(passageLog), isDone, continueCursor };
}

/**
 * Count the next batch of logs: verse logs, then passage logs, oldest first.
 * True while there is more to count. Each step writes the state row, so a
 * concurrent save re-runs against the recount's progress (see
 * {@link recountWillCount}).
 */
async function recountStep(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  startedAt: number,
): Promise<boolean> {
  const state = await loadDayState(ctx, userId, timeZone);
  const recount = state?.recount;
  if (!state || recount?.startedAt !== startedAt) return false;

  const windowStart = zonedDayStarts(
    startedAt,
    BACKFILL_WINDOW_DAYS,
    timeZone,
  )[0];
  const page = await logPage(
    ctx,
    recount.table,
    userId,
    windowStart,
    recount.cursor,
  );
  await addLogsToDays(ctx, userId, timeZone, page.logs);

  let next: Recount | undefined;
  if (!page.isDone) {
    next = { ...recount, cursor: page.continueCursor };
    const last = page.logs[page.logs.length - 1];
    if (last) next.reached = last.createdAt;
  } else if (recount.table === "verseMemoryReviews") {
    next = { startedAt, table: "passageReviews", cursor: null };
  }
  await ctx.db.patch(state._id, {
    recount: next,
    ...(next
      ? {}
      : { backfilled: true, version: REVIEW_ACTIVITY_DAYS_VERSION }),
    updatedAt: startedAt,
  });
  return next !== undefined;
}

/**
 * True when the running recount will still read a just-saved log, so the
 * save must not count it too. The recount reads the verse table, then the
 * passage table, in `createdAt` order: a log it has passed (a held miss
 * applied later, dated to its try) or one in a table it has finished is the
 * save's to count. A log at `reached` sorts after the ones already read.
 */
function recountWillCount(recount: Recount, log: ReviewLogRow): boolean {
  const table: LogTable = log.passage ? "passageReviews" : "verseMemoryReviews";
  if (table !== recount.table) return table === "passageReviews";
  return recount.reached === undefined || log.createdAt >= recount.reached;
}

/**
 * Count one just-inserted log in its local day's running totals. Every verse
 * and passage review insert goes through here. Without a `timeZone` there is
 * no day to count it in, and the next recount picks it up.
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
    // Patch the state row so this save and any recount step run one after
    // the other, and the check below sees the recount's progress.
    await ctx.db.patch(state._id, { updatedAt: log.createdAt });
    if (!state.recount || recountWillCount(state.recount, log)) return;
  }
  await addLogsToDays(ctx, userId, tz, [log]);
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
  await countReviewForActivity(ctx, row.userId, timeZone, verseLog(row));
  if (row.localDate) {
    await countPracticeDay(ctx, row.userId, row.localDate, verseLog(row));
  }
}
