import type { FunctionReference } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  reviewActivityFromPracticeDays,
  zonedDayStarts,
} from "../../src/lib/dashboard-buckets";
import { zonedDateKey } from "../../src/lib/day-time";
import { countPracticeDay, loadUserTimeStateForWrite } from "./dayStamp";
import { passageLog } from "./reviewActivityDays";

const PAGE_SIZE = 1000;
/** createdAt lower bound that includes every log. */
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
    updatedAt: patch.updatedAt,
    ...(patch.lastTimeZone !== undefined
      ? { lastTimeZone: patch.lastTimeZone }
      : {}),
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

/** True when the user has any verse or passage practice log. */
export async function hasPracticeLogs(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<boolean> {
  const verse = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .first();
  if (verse) return true;
  const passage = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .first();
  return passage !== null;
}

/**
 * Start the one-time per-person backfill if it hasn't started. Users with
 * practice logs are dated in UTC; users with none are marked done without a
 * legacy zone. Step 1 runs here; log pages chain through `nextStep`.
 */
export async function startPracticeBackfill(
  ctx: MutationCtx,
  userId: Id<"users">,
  nextStep: PracticeBackfillStepRef,
): Promise<void> {
  const existing = await loadUserTimeStateForWrite(ctx, userId);
  if (existing?.practiceBackfilledAt !== undefined) return;
  if (existing?.practiceBackfill) {
    await ctx.scheduler.runAfter(0, nextStep, { userId });
    return;
  }

  const now = Date.now();
  if (!(await hasPracticeLogs(ctx, userId))) {
    await writeTimeState(ctx, userId, existing, {
      practiceBackfilledAt: now,
      updatedAt: now,
    });
    return;
  }

  await writeTimeState(ctx, userId, existing, {
    lastTimeZone: existing?.lastTimeZone ?? "UTC",
    legacyTimeZone: "UTC",
    practiceBackfill: {
      table: "verseMemoryReviews",
      cursor: null,
      from: FROM_BEGINNING,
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

  const legacyZone = state.legacyTimeZone ?? "UTC";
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

/** Progress heatmap from the per-person day totals. */
export async function loadPracticeActivity(
  ctx: QueryCtx,
  userId: Id<"users">,
  now: number,
  timeZone: string,
  heatmapDays: number,
  trendDays: number,
) {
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
