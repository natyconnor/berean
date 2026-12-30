import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  countsTowardAccuracy,
  countsTowardActivity,
  type ReviewLogRow,
} from "../../src/lib/dashboard-buckets";
import { normalizeTimeZone, zonedDateKey } from "../../src/lib/day-time";

const DUPLICATE_TAKE = 8;

export const stampArgValidators = {
  doneAt: v.optional(v.number()),
  deviceId: v.optional(v.string()),
};

export type StampArgs = {
  timeZone?: string;
  doneAt?: number;
  deviceId?: string;
};

export type DayStamp = {
  localDate: string;
  timeZone: string;
};

export type AcceptedStamp = DayStamp & { at: number };

export type CheckInTimes = {
  checkedInAt: number;
  previousCheckedInAt?: number;
};

/** Earlier of this check-in and the one before it (the reconnect-order rule). */
export function checkInThreshold(checkIn: CheckInTimes): number {
  if (checkIn.previousCheckedInAt === undefined) return checkIn.checkedInAt;
  return Math.min(checkIn.checkedInAt, checkIn.previousCheckedInAt);
}

/**
 * Late-save rule: `doneAt` wins only if it is strictly after the device's
 * check-in threshold and strictly before `serverNow`. Missing `doneAt` or
 * check-in uses server time. There is no cap on wait length.
 */
export function acceptedTime(args: {
  serverNow: number;
  doneAt?: number;
  checkIn: CheckInTimes | null;
}): number {
  const { serverNow, doneAt, checkIn } = args;
  if (doneAt === undefined || checkIn === null) return serverNow;
  const threshold = checkInThreshold(checkIn);
  if (doneAt > threshold && doneAt < serverNow) return doneAt;
  return serverNow;
}

export async function readUserTimeState(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
) {
  const rows = await ctx.db
    .query("userTimeState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(DUPLICATE_TAKE);
  return rows[0] ?? null;
}

export async function loadUserTimeStateForWrite(
  ctx: MutationCtx,
  userId: Id<"users">,
) {
  const rows = await ctx.db
    .query("userTimeState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .take(DUPLICATE_TAKE);
  const first = rows[0] ?? null;
  for (const extra of rows.slice(1)) {
    await ctx.db.delete(extra._id);
  }
  return first;
}

export async function rememberTimeZone(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string,
  now: number,
): Promise<string> {
  const tz = normalizeTimeZone(timeZone);
  const existing = await loadUserTimeStateForWrite(ctx, userId);
  if (!existing) {
    await ctx.db.insert("userTimeState", {
      userId,
      lastTimeZone: tz,
      updatedAt: now,
    });
    return tz;
  }
  if (existing.lastTimeZone !== tz) {
    await ctx.db.patch(existing._id, { lastTimeZone: tz, updatedAt: now });
  }
  return tz;
}

async function resolveTimeZone(
  ctx: MutationCtx,
  userId: Id<"users">,
  timeZone: string | undefined,
  now: number,
): Promise<string> {
  if (timeZone) return await rememberTimeZone(ctx, userId, timeZone, now);
  const existing = await loadUserTimeStateForWrite(ctx, userId);
  if (existing?.lastTimeZone) return existing.lastTimeZone;
  return await rememberTimeZone(ctx, userId, "UTC", now);
}

export async function loadDeviceCheckIn(
  ctx: MutationCtx,
  userId: Id<"users">,
  deviceId: string,
) {
  const rows = await ctx.db
    .query("deviceCheckIns")
    .withIndex("by_userId_deviceId", (q) =>
      q.eq("userId", userId).eq("deviceId", deviceId),
    )
    .take(DUPLICATE_TAKE);
  const first = rows[0] ?? null;
  for (const extra of rows.slice(1)) {
    await ctx.db.delete(extra._id);
  }
  return first;
}

export async function recordDeviceCheckIn(
  ctx: MutationCtx,
  userId: Id<"users">,
  deviceId: string,
  serverNow: number,
): Promise<void> {
  const existing = await loadDeviceCheckIn(ctx, userId, deviceId);
  if (!existing) {
    await ctx.db.insert("deviceCheckIns", {
      userId,
      deviceId,
      checkedInAt: serverNow,
    });
    return;
  }
  await ctx.db.patch(existing._id, {
    previousCheckedInAt: existing.checkedInAt,
    checkedInAt: serverNow,
  });
}

/**
 * One `Date.now()` and one late-save check. `at` is the moment to schedule
 * from; `localDate` is that moment in the resolved zone.
 */
export async function acceptedStampFor(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: StampArgs,
): Promise<AcceptedStamp> {
  const serverNow = Date.now();
  const timeZone = await resolveTimeZone(ctx, userId, args.timeZone, serverNow);
  const checkIn =
    args.deviceId !== undefined
      ? await loadDeviceCheckIn(ctx, userId, args.deviceId)
      : null;
  const at = acceptedTime({
    serverNow,
    doneAt: args.doneAt,
    checkIn,
  });
  return { at, localDate: zonedDateKey(at, timeZone), timeZone };
}

export async function stampFor(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: StampArgs,
): Promise<DayStamp> {
  const { localDate, timeZone } = await acceptedStampFor(ctx, userId, args);
  return { localDate, timeZone };
}

/** Retry key: client `now`, or `createdAt` on rows from before `clientNow`. */
export function isRetryOfClientNow(
  row: { clientNow?: number; createdAt: number },
  clientNow: number,
): boolean {
  return row.clientNow !== undefined
    ? row.clientNow === clientNow
    : row.createdAt === clientNow;
}

/** Stamp a pre-deploy hold from its try time in its saved (or last known) zone. */
export async function stampFromHeld(
  ctx: MutationCtx,
  userId: Id<"users">,
  held: { localDate?: string; timeZone?: string; attemptedAt: number },
): Promise<DayStamp> {
  if (held.localDate && held.timeZone) {
    return { localDate: held.localDate, timeZone: held.timeZone };
  }
  if (held.timeZone) {
    const timeZone = normalizeTimeZone(held.timeZone);
    return {
      localDate: zonedDateKey(held.attemptedAt, timeZone),
      timeZone,
    };
  }
  const timeZone = await resolveTimeZone(ctx, userId, undefined, Date.now());
  return {
    localDate: zonedDateKey(held.attemptedAt, timeZone),
    timeZone,
  };
}

export async function addPracticeDayDelta(
  ctx: MutationCtx,
  userId: Id<"users">,
  localDate: string,
  delta: { count: number; accuracySum: number; accuracyCount: number },
): Promise<void> {
  if (delta.count === 0 && delta.accuracyCount === 0) return;

  const existingRows = await ctx.db
    .query("userPracticeDays")
    .withIndex("by_userId_localDate", (q) =>
      q.eq("userId", userId).eq("localDate", localDate),
    )
    .take(DUPLICATE_TAKE);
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
      count: count + delta.count,
      accuracySum: accuracySum + delta.accuracySum,
      accuracyCount: accuracyCount + delta.accuracyCount,
    });
    for (const extra of existingRows.slice(1)) {
      await ctx.db.delete(extra._id);
    }
    return;
  }
  await ctx.db.insert("userPracticeDays", {
    userId,
    localDate,
    count: delta.count,
    accuracySum: delta.accuracySum,
    accuracyCount: delta.accuracyCount,
  });
}

export async function countPracticeDay(
  ctx: MutationCtx,
  userId: Id<"users">,
  localDate: string,
  log: Pick<ReviewLogRow, "accuracy"> &
    Partial<Pick<ReviewLogRow, "holdSchedule" | "mode" | "stage" | "passage">>,
): Promise<void> {
  await addPracticeDayDelta(ctx, userId, localDate, {
    count: countsTowardActivity(log) ? 1 : 0,
    accuracySum: countsTowardAccuracy(log) ? log.accuracy : 0,
    accuracyCount: countsTowardAccuracy(log) ? 1 : 0,
  });
}
