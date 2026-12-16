import type { FunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  reviewActivityFromPracticeDays,
  zonedDayStarts,
} from "../../src/lib/dashboard-buckets";
import {
  normalizeTimeZone,
  startOfZonedDay,
  zonedDateKey,
} from "../../src/lib/day-time";
import {
  addPracticeDayDelta,
  countPracticeDay,
  loadUserTimeStateForWrite,
  readUserTimeState,
} from "./dayStamp";
import { isCurrent, passageLog } from "./reviewActivityDays";

const PAGE_SIZE = 1000;
/** createdAt lower bound that includes every log (no stamped tries, or no totals). */
const FROM_BEGINNING = 0;

type LogTable = "verseMemoryReviews" | "passageReviews";

export type PracticeBackfillStepRef = FunctionReference<
  "mutation",
  "internal",
  { userId: Id<"users"> },
  null
>;

function verseLog(
  row: Pick<
    Doc<"verseMemoryReviews">,
    "createdAt" | "accuracy" | "mode" | "stage" | "holdSchedule"
  >,
) {
  return {
    createdAt: row.createdAt,
    accuracy: row.accuracy,
    mode: row.mode,
    stage: row.stage,
    ...(row.holdSchedule ? { holdSchedule: true as const } : {}),
  };
}

function isStamped(row: { localDate?: string }): boolean {
  return !!row.localDate;
}

async function earliestStampedCreatedAt(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<number | null> {
  let earliest: number | null = null;
  for (const table of ["verseMemoryReviews", "passageReviews"] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex("by_userId_localDate", (q) =>
        q.eq("userId", userId).gt("localDate", ""),
      )
      .collect();
    for (const row of rows) {
      if (earliest === null || row.createdAt < earliest) {
        earliest = row.createdAt;
      }
    }
  }
  return earliest;
}

/** Most recently used zone in the existing per-zone totals, else `deviceZone`. */
export async function pickLegacyTimeZone(
  ctx: MutationCtx,
  userId: Id<"users">,
  deviceZone: string,
): Promise<string> {
  const states = await ctx.db
    .query("userMemoryReviewDayState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  let best: {
    timeZone: string;
    newestDayStart: number;
    updatedAt: number;
  } | null = null;
  for (const state of states) {
    if (!isCurrent(state)) continue;
    const days = await ctx.db
      .query("userMemoryReviewDays")
      .withIndex("by_userId_timeZone_dayStart", (q) =>
        q.eq("userId", userId).eq("timeZone", state.timeZone),
      )
      .collect();
    if (days.length === 0) continue;
    let newestDayStart = days[0].dayStart;
    for (const day of days) {
      if (day.dayStart > newestDayStart) newestDayStart = day.dayStart;
    }
    const cand = {
      timeZone: state.timeZone,
      newestDayStart,
      updatedAt: state.updatedAt,
    };
    if (
      !best ||
      cand.newestDayStart > best.newestDayStart ||
      (cand.newestDayStart === best.newestDayStart &&
        cand.updatedAt > best.updatedAt)
    ) {
      best = cand;
    }
  }
  return best?.timeZone ?? normalizeTimeZone(deviceZone);
}

async function copyLegacyDaysBefore(
  ctx: MutationCtx,
  userId: Id<"users">,
  legacyZone: string,
  beforeDayStart: number | null,
): Promise<void> {
  const rows = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId_timeZone_dayStart", (q) => {
      const qz = q.eq("userId", userId).eq("timeZone", legacyZone);
      return beforeDayStart === null ? qz : qz.lt("dayStart", beforeDayStart);
    })
    .collect();
  for (const row of rows) {
    await addPracticeDayDelta(
      ctx,
      userId,
      zonedDateKey(row.dayStart, legacyZone),
      {
        count: row.count,
        accuracySum: row.accuracySum,
        accuracyCount: row.accuracyCount,
      },
    );
  }
}

async function writeTimeState(
  ctx: MutationCtx,
  userId: Id<"users">,
  existing: Doc<"userTimeState"> | null,
  patch: {
    lastTimeZone?: string;
    legacyTimeZone?: string;
    practiceBackfill?: Doc<"userTimeState">["practiceBackfill"];
    practiceBackfilledAt?: number;
    updatedAt: number;
  },
): Promise<void> {
  if (existing) {
    await ctx.db.patch(existing._id, patch);
    return;
  }
  await ctx.db.insert("userTimeState", {
    userId,
    lastTimeZone: patch.lastTimeZone ?? "UTC",
    updatedAt: patch.updatedAt,
    ...(patch.legacyTimeZone !== undefined
      ? { legacyTimeZone: patch.legacyTimeZone }
      : {}),
    ...(patch.practiceBackfill !== undefined
      ? { practiceBackfill: patch.practiceBackfill }
      : {}),
    ...(patch.practiceBackfilledAt !== undefined
      ? { practiceBackfilledAt: patch.practiceBackfilledAt }
      : {}),
  });
}

function deviceZoneOf(
  sentTimeZone: string | undefined,
  lastTimeZone: string | undefined,
): string {
  return normalizeTimeZone(sentTimeZone ?? lastTimeZone ?? "UTC");
}

/** True when a current (v2) per-zone totals state has at least one day row. */
export async function hasLegacyTotals(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<boolean> {
  const states = await ctx.db
    .query("userMemoryReviewDayState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const state of states) {
    if (!isCurrent(state)) continue;
    const day = await ctx.db
      .query("userMemoryReviewDays")
      .withIndex("by_userId_timeZone_dayStart", (q) =>
        q.eq("userId", userId).eq("timeZone", state.timeZone),
      )
      .first();
    if (day) return true;
  }
  return false;
}

/**
 * Start the one-time per-person backfill if it hasn't started. Step 1 runs
 * here; log pages chain through `nextStep`.
 */
export async function startPracticeBackfill(
  ctx: MutationCtx,
  userId: Id<"users">,
  sentTimeZone: string | undefined,
  nextStep: PracticeBackfillStepRef,
): Promise<void> {
  const existing = await loadUserTimeStateForWrite(ctx, userId);
  if (existing?.practiceBackfilledAt !== undefined) return;
  if (existing?.practiceBackfill) {
    await ctx.scheduler.runAfter(0, nextStep, { userId });
    return;
  }

  const now = Date.now();
  const deviceZone = deviceZoneOf(sentTimeZone, existing?.lastTimeZone);
  const legacyZone = await pickLegacyTimeZone(ctx, userId, deviceZone);
  // No device zone and no saved zone: keep the zone we dated history in,
  // so a later no-zone save uses that last-known zone (#519).
  const lastTimeZone =
    existing?.lastTimeZone ??
    (sentTimeZone !== undefined ? deviceZone : legacyZone);
  const earliestStamped = await earliestStampedCreatedAt(ctx, userId);

  if (!(await hasLegacyTotals(ctx, userId))) {
    await writeTimeState(ctx, userId, existing, {
      lastTimeZone,
      legacyTimeZone: legacyZone,
      practiceBackfill: {
        table: "verseMemoryReviews",
        cursor: null,
        from: FROM_BEGINNING,
      },
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, nextStep, { userId });
    return;
  }

  if (earliestStamped === null) {
    await copyLegacyDaysBefore(ctx, userId, legacyZone, null);
    await writeTimeState(ctx, userId, existing, {
      lastTimeZone,
      legacyTimeZone: legacyZone,
      practiceBackfilledAt: now,
      updatedAt: now,
    });
    return;
  }

  const d0 = startOfZonedDay(earliestStamped, legacyZone);
  await copyLegacyDaysBefore(ctx, userId, legacyZone, d0);
  await writeTimeState(ctx, userId, existing, {
    lastTimeZone,
    legacyTimeZone: legacyZone,
    practiceBackfill: {
      table: "verseMemoryReviews",
      cursor: null,
      from: d0,
    },
    updatedAt: now,
  });
  await ctx.scheduler.runAfter(0, nextStep, { userId });
}

async function logPage(
  ctx: MutationCtx,
  table: LogTable,
  userId: Id<"users">,
  from: number,
  cursor: string | null,
) {
  const paginationOpts = { numItems: PAGE_SIZE, cursor };
  if (table === "verseMemoryReviews") {
    return await ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_userId_createdAt", (q) =>
        q.eq("userId", userId).gte("createdAt", from),
      )
      .paginate(paginationOpts);
  }
  return await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) =>
      q.eq("userId", userId).gte("createdAt", from),
    )
    .paginate(paginationOpts);
}

/** One log page. True while another page remains. */
export async function runPracticeBackfillStep(
  ctx: MutationCtx,
  userId: Id<"users">,
  nextStep: PracticeBackfillStepRef,
): Promise<void> {
  const state = await loadUserTimeStateForWrite(ctx, userId);
  const running = state?.practiceBackfill;
  if (!state || state.practiceBackfilledAt !== undefined || !running) return;

  const legacyZone = state.legacyTimeZone ?? state.lastTimeZone;
  const page = await logPage(
    ctx,
    running.table,
    userId,
    running.from,
    running.cursor,
  );
  for (const row of page.page) {
    if (isStamped(row)) continue;
    const localDate = zonedDateKey(row.createdAt, legacyZone);
    if (running.table === "verseMemoryReviews") {
      await countPracticeDay(
        ctx,
        userId,
        localDate,
        verseLog(row as Doc<"verseMemoryReviews">),
      );
    } else {
      await countPracticeDay(ctx, userId, localDate, passageLog(row));
    }
  }

  const now = Date.now();
  if (!page.isDone) {
    await ctx.db.patch(state._id, {
      practiceBackfill: {
        ...running,
        cursor: page.continueCursor,
      },
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, nextStep, { userId });
    return;
  }
  if (running.table === "verseMemoryReviews") {
    await ctx.db.patch(state._id, {
      practiceBackfill: {
        table: "passageReviews",
        cursor: null,
        from: running.from,
      },
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(0, nextStep, { userId });
    return;
  }
  await ctx.db.patch(state._id, {
    practiceBackfill: undefined,
    practiceBackfilledAt: now,
    updatedAt: now,
  });
}

/** Progress heatmap once the backfill has finished; null before that. */
export async function loadPracticeActivityIfReady(
  ctx: QueryCtx,
  userId: Id<"users">,
  now: number,
  timeZone: string,
  heatmapDays: number,
  trendDays: number,
) {
  const state = await readUserTimeState(ctx, userId);
  if (state?.practiceBackfilledAt === undefined) return null;
  const heatmapDayStarts = zonedDayStarts(now, heatmapDays, timeZone);
  const trendDayStarts = zonedDayStarts(now, trendDays, timeZone);
  const keys = [...heatmapDayStarts, ...trendDayStarts].map((dayStart) =>
    zonedDateKey(dayStart, timeZone),
  );
  keys.sort();
  const first = keys[0];
  const last = keys[keys.length - 1];
  const rows =
    first === undefined || last === undefined
      ? []
      : await ctx.db
          .query("userPracticeDays")
          .withIndex("by_userId_localDate", (q) =>
            q
              .eq("userId", userId)
              .gte("localDate", first)
              .lte("localDate", last),
          )
          .collect();
  return reviewActivityFromPracticeDays(
    rows,
    heatmapDayStarts,
    trendDayStarts,
    timeZone,
  );
}

/** Drop per-person totals and backfill markers so a reseed can rebuild them. */
export async function clearPracticeBackfillState(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  const days = await ctx.db
    .query("userPracticeDays")
    .withIndex("by_userId_localDate", (q) => q.eq("userId", userId))
    .collect();
  for (const row of days) {
    await ctx.db.delete(row._id);
  }
  const state = await loadUserTimeStateForWrite(ctx, userId);
  if (!state) return;
  await ctx.db.patch(state._id, {
    legacyTimeZone: undefined,
    practiceBackfill: undefined,
    practiceBackfilledAt: undefined,
  });
}
