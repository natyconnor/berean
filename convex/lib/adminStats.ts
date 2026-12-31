import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { countsTowardActivity } from "../../src/lib/dashboard-buckets";
import {
  groupAdminDailyRows,
  latestPeriodIndex,
  pacificDateKey,
  PACIFIC_TIME_ZONE,
  shiftPacificDate,
  startOfPacificDate,
  type AdminDailyRow,
  type AdminStatsGrouping,
  type AdminStatsPeriod,
} from "../../src/lib/admin-stats";
import { makeClock } from "../../src/lib/year-in-review/context";
import { buildVerseHistory } from "../../src/lib/year-in-review/memory-history";
import { calendarDaysBetween } from "../../src/lib/year-in-review/stamp";
import type { YearInReviewVerseMemory } from "../../src/lib/year-in-review/types";
import { getCurrentUserIdOrNull, isStatsAdmin } from "./auth";
import { passageMemorized } from "./yearInReview";
import {
  envFlagOn,
  PREVIEW_ADMIN_STATS_FLAG,
  SAMPLE_DATA_FLAG,
} from "./seed/devSeedSupport";

export const ADMIN_STATS_LAUNCH_JOB = "adminStatsLaunch";
export const ADMIN_STATS_BACKFILL_JOB = "backfillAdminStats";

export const PREVIEW_ADMIN_STATS_FLAG_NAME = PREVIEW_ADMIN_STATS_FLAG;

/** Public production Convex URL. Functions always see `CONVEX_CLOUD_URL`. */
export const PRODUCTION_CONVEX_CLOUD_URL =
  "https://honorable-kudu-771.convex.cloud";

export function isConvexProductionDeployment(): boolean {
  return (process.env.CONVEX_CLOUD_URL ?? "") === PRODUCTION_CONVEX_CLOUD_URL;
}

export function isPreviewAdminStatsFlagHonored(): boolean {
  // Convex functions are guaranteed `CONVEX_CLOUD_URL` and `CONVEX_SITE_URL`,
  // not `CONVEX_DEPLOYMENT`. Missing the URL refuses rather than fail open.
  // Matching the production cloud URL refuses even if both preview flags are on.
  const cloudUrl = process.env.CONVEX_CLOUD_URL ?? "";
  if (cloudUrl === "" || isConvexProductionDeployment()) return false;
  if (!envFlagOn(SAMPLE_DATA_FLAG)) return false;
  return envFlagOn(PREVIEW_ADMIN_STATS_FLAG);
}

export async function isAnonymousPreviewUser(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<boolean> {
  const user = await ctx.db.get(userId);
  if (!user) return false;
  const accounts = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
    .collect();
  const hasAnonymous =
    ("isAnonymous" in user && user.isAnonymous === true) ||
    accounts.some((account) => account.provider === "anonymous");
  const hasGoogle = accounts.some((account) => account.provider === "google");
  return hasAnonymous && !hasGoogle;
}

export async function isAdminStatsAllowed(
  ctx: QueryCtx | MutationCtx,
): Promise<boolean> {
  if (await isStatsAdmin(ctx)) return true;
  if (!isPreviewAdminStatsFlagHonored()) return false;
  const userId = await getCurrentUserIdOrNull(ctx);
  if (!userId) return false;
  return await isAnonymousPreviewUser(ctx, userId);
}

export async function requireAdminStatsAccess(
  ctx: QueryCtx | MutationCtx,
): Promise<void> {
  if (await isAdminStatsAllowed(ctx)) return;
  throw new ConvexError("Not found");
}

export async function readLaunchDay(
  ctx: QueryCtx | MutationCtx,
): Promise<string | null> {
  const row = await ctx.db
    .query("jobCompletions")
    .withIndex("by_name", (q) => q.eq("name", ADMIN_STATS_LAUNCH_JOB))
    .unique();
  if (!row) return null;
  return pacificDateKey(row.completedAt);
}

export async function ensureLaunchDay(
  ctx: MutationCtx,
  now: number,
): Promise<string> {
  const existing = await ctx.db
    .query("jobCompletions")
    .withIndex("by_name", (q) => q.eq("name", ADMIN_STATS_LAUNCH_JOB))
    .unique();
  if (existing) return pacificDateKey(existing.completedAt);
  await ctx.db.insert("jobCompletions", {
    name: ADMIN_STATS_LAUNCH_JOB,
    completedAt: now,
  });
  return pacificDateKey(now);
}

function appendUnique(
  ids: Id<"users">[],
  userId: Id<"users"> | undefined,
): Id<"users">[] {
  if (!userId || ids.includes(userId)) return ids;
  return [...ids, userId];
}

function emptyStats(
  day: string,
): Omit<Doc<"adminDailyStats">, "_id" | "_creationTime"> {
  return {
    day,
    ready: false,
    signups: 0,
    notes: 0,
    highlights: 0,
    verseLinks: 0,
    practiceTries: 0,
    versesMemorized: 0,
    versesMastered: 0,
    passagesMemorized: 0,
    passagesMastered: 0,
    activeUserIds: [],
    practiceUserIds: [],
  };
}

export async function loadDay(
  ctx: QueryCtx | MutationCtx,
  day: string,
): Promise<Doc<"adminDailyStats"> | null> {
  return await ctx.db
    .query("adminDailyStats")
    .withIndex("by_day", (q) => q.eq("day", day))
    .unique();
}

async function loadOrCreateDay(
  ctx: MutationCtx,
  day: string,
): Promise<Doc<"adminDailyStats">> {
  const existing = await loadDay(ctx, day);
  if (existing) return existing;
  const id = await ctx.db.insert("adminDailyStats", emptyStats(day));
  const created = await ctx.db.get(id);
  if (!created) throw new Error("Failed to create admin daily stats");
  return created;
}

export type AdminDayDelta = {
  signups?: number;
  notes?: number;
  highlights?: number;
  verseLinks?: number;
  practiceTries?: number;
  versesMemorized?: number;
  versesMastered?: number;
  passagesMemorized?: number;
  passagesMastered?: number;
  activeUserId?: Id<"users">;
  practiceUserId?: Id<"users">;
  visitorUserId?: Id<"users">;
  enableVisitors?: boolean;
};

export async function bumpDay(
  ctx: MutationCtx,
  day: string,
  delta: AdminDayDelta,
): Promise<void> {
  const row = await loadOrCreateDay(ctx, day);
  if (row.ready) return;
  await ctx.db.patch(row._id, {
    signups: row.signups + (delta.signups ?? 0),
    notes: row.notes + (delta.notes ?? 0),
    highlights: row.highlights + (delta.highlights ?? 0),
    verseLinks: row.verseLinks + (delta.verseLinks ?? 0),
    practiceTries: row.practiceTries + (delta.practiceTries ?? 0),
    versesMemorized: row.versesMemorized + (delta.versesMemorized ?? 0),
    versesMastered: row.versesMastered + (delta.versesMastered ?? 0),
    passagesMemorized: row.passagesMemorized + (delta.passagesMemorized ?? 0),
    passagesMastered: row.passagesMastered + (delta.passagesMastered ?? 0),
    activeUserIds: appendUnique(row.activeUserIds, delta.activeUserId),
    practiceUserIds: appendUnique(row.practiceUserIds, delta.practiceUserId),
    ...(delta.enableVisitors || delta.visitorUserId
      ? {
          visitorUserIds: appendUnique(
            row.visitorUserIds ?? [],
            delta.visitorUserId,
          ),
        }
      : {}),
  });
}

export function dayRange(day: string): { start: number; end: number } {
  const start = startOfPacificDate(day);
  return { start, end: startOfPacificDate(shiftPacificDate(day, 1)) };
}

function inRange(ts: number, start: number, end: number): boolean {
  return ts >= start && ts < end;
}

export async function countDayEvents(
  ctx: MutationCtx,
  day: string,
): Promise<void> {
  const { start, end } = dayRange(day);
  const users = await ctx.db
    .query("users")
    .withIndex("by_creation_time", (q) =>
      q.gte("_creationTime", start).lt("_creationTime", end),
    )
    .collect();
  for (let i = 0; i < users.length; i += 1) {
    await bumpDay(ctx, day, { signups: 1 });
  }

  const notes = await ctx.db
    .query("notes")
    .withIndex("by_createdAt", (q) =>
      q.gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  for (const note of notes) {
    if (note.imported === true) continue;
    await bumpDay(ctx, day, {
      notes: 1,
      ...(note.userId ? { activeUserId: note.userId } : {}),
    });
  }

  const highlights = await ctx.db
    .query("highlights")
    .withIndex("by_createdAt", (q) =>
      q.gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  for (const highlight of highlights) {
    await bumpDay(ctx, day, {
      highlights: 1,
      activeUserId: highlight.userId,
    });
  }

  const verseLinks = await ctx.db
    .query("verseLinks")
    .withIndex("by_creation_time", (q) =>
      q.gte("_creationTime", start).lt("_creationTime", end),
    )
    .collect();
  for (const link of verseLinks) {
    await bumpDay(ctx, day, {
      verseLinks: 1,
      ...(link.userId ? { activeUserId: link.userId } : {}),
    });
  }

  const inlineLinks = await ctx.db
    .query("noteInlineVerseLinks")
    .withIndex("by_creation_time", (q) =>
      q.gte("_creationTime", start).lt("_creationTime", end),
    )
    .collect();
  for (const link of inlineLinks) {
    await bumpDay(ctx, day, {
      verseLinks: 1,
      ...(link.userId ? { activeUserId: link.userId } : {}),
    });
  }

  const verseTries = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_createdAt", (q) =>
      q.gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  for (const tryRow of verseTries) {
    if (!countsTowardActivity(tryRow)) continue;
    await bumpDay(ctx, day, {
      practiceTries: 1,
      activeUserId: tryRow.userId,
      practiceUserId: tryRow.userId,
    });
  }

  const passageTries = await ctx.db
    .query("passageReviews")
    .withIndex("by_createdAt", (q) =>
      q.gte("createdAt", start).lt("createdAt", end),
    )
    .collect();
  for (const tryRow of passageTries) {
    await bumpDay(ctx, day, {
      practiceTries: 1,
      activeUserId: tryRow.userId,
      practiceUserId: tryRow.userId,
    });
  }
}

function placeholderRef() {
  return { book: "Genesis", chapter: 1, startVerse: 1, endVerse: 1 };
}

function verseAsHistory(
  verse: Doc<"verseMemory">,
  reviews: Doc<"verseMemoryReviews">[],
): YearInReviewVerseMemory {
  const since = verse.startedOverAt ?? 0;
  const tries = reviews
    .filter((row) => row.createdAt >= since && !row.holdSchedule)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((row) => ({
      t: row.createdAt,
      mode: row.mode,
      accuracy: row.accuracy,
      stage: row.stage,
    }));
  return {
    id: verse._id,
    ref: placeholderRef(),
    status: verse.status,
    learnStage: verse.learnStage,
    intervalDays: verse.intervalDays,
    tries,
  };
}

export function verseStageTimes(
  verse: Doc<"verseMemory">,
  reviews: Doc<"verseMemoryReviews">[],
  now: number,
): { memorizedAt: number | null; masteredAt: number | null } {
  const clock = makeClock(2099, PACIFIC_TIME_ZONE, now);
  const history = buildVerseHistory(verseAsHistory(verse, reviews), clock);
  return { memorizedAt: history.memorizedAt, masteredAt: history.masteredAt };
}

function passageMasteredAt(
  passage: Doc<"passageMemory">,
  reviews: Doc<"passageReviews">[],
  memorizedAt: number | null,
): number | null {
  if (passage.status !== "mastered") return null;
  const since = passage.startedOverAt ?? 0;
  const times = reviews
    .filter((row) => row.kind === "review" && row.createdAt >= since)
    .map((row) => row.createdAt)
    .sort((a, b) => a - b);
  if (memorizedAt !== null && !times.includes(memorizedAt)) {
    times.unshift(memorizedAt);
  }
  for (let i = 0; i < times.length; i += 1) {
    const cur = times[i] ?? 0;
    const next = times[i + 1];
    const gapDays =
      next === undefined
        ? passage.intervalDays
        : calendarDaysBetween(pacificDateKey(cur), pacificDateKey(next));
    if (gapDays >= 30) return cur;
  }
  return times[times.length - 1] ?? null;
}

export async function countVerseStagesPage(
  ctx: MutationCtx,
  day: string | null,
  beforeDay: string | null,
  cursor: string | null,
  now: number,
  batchSize: number,
): Promise<{ isDone: boolean; continueCursor: string | null }> {
  const { page, isDone, continueCursor } = await ctx.db
    .query("verseMemory")
    .paginate({ cursor, numItems: batchSize });
  const { start, end } =
    day !== null ? dayRange(day) : { start: 0, end: Number.POSITIVE_INFINITY };

  for (const verse of page) {
    const reviews = await ctx.db
      .query("verseMemoryReviews")
      .withIndex("by_verseMemoryId_createdAt", (q) =>
        q.eq("verseMemoryId", verse._id),
      )
      .collect();
    const times = verseStageTimes(verse, reviews, now);
    for (const [field, ts] of [
      ["versesMemorized", times.memorizedAt],
      ["versesMastered", times.masteredAt],
    ] as const) {
      if (ts === null || !inRange(ts, start, end)) continue;
      const when = pacificDateKey(ts);
      if (beforeDay !== null && when >= beforeDay) continue;
      await bumpDay(ctx, day ?? when, { [field]: 1 });
    }
  }
  return { isDone, continueCursor };
}

export async function countPassageStagesPage(
  ctx: MutationCtx,
  day: string | null,
  beforeDay: string | null,
  cursor: string | null,
  batchSize: number,
): Promise<{ isDone: boolean; continueCursor: string | null }> {
  const { page, isDone, continueCursor } = await ctx.db
    .query("passageMemory")
    .paginate({ cursor, numItems: batchSize });
  const { start, end } =
    day !== null ? dayRange(day) : { start: 0, end: Number.POSITIVE_INFINITY };

  for (const passage of page) {
    const reviews = await ctx.db
      .query("passageReviews")
      .withIndex("by_packId", (q) => q.eq("packId", passage.packId))
      .collect();
    const owned = reviews.filter((row) => row.passageMemoryId === passage._id);
    const memorized = await passageMemorized(ctx, passage);
    const memorizedAt = memorized?.createdAt ?? null;
    const masteredAt = passageMasteredAt(passage, owned, memorizedAt);
    for (const [field, ts] of [
      ["passagesMemorized", memorizedAt],
      ["passagesMastered", masteredAt],
    ] as const) {
      if (ts === null || !inRange(ts, start, end)) continue;
      const when = pacificDateKey(ts);
      if (beforeDay !== null && when >= beforeDay) continue;
      await bumpDay(ctx, day ?? when, { [field]: 1 });
    }
  }
  return { isDone, continueCursor };
}

export async function copyVisitsForDay(
  ctx: MutationCtx,
  day: string,
): Promise<void> {
  const visits = await ctx.db
    .query("adminDailyVisits")
    .withIndex("by_day", (q) => q.eq("day", day))
    .collect();
  await bumpDay(ctx, day, { enableVisitors: true });
  for (const visit of visits) {
    await bumpDay(ctx, day, { visitorUserId: visit.userId });
    await ctx.db.delete(visit._id);
  }
}

export async function markDayReady(
  ctx: MutationCtx,
  day: string,
): Promise<void> {
  const row = await loadOrCreateDay(ctx, day);
  if (!row.ready) await ctx.db.patch(row._id, { ready: true });
}

export async function fillEmptyDays(
  ctx: MutationCtx,
  fromDay: string,
  beforeDay: string,
): Promise<void> {
  for (let day = fromDay; day < beforeDay; day = shiftPacificDate(day, 1)) {
    await loadOrCreateDay(ctx, day);
  }
}

export async function publishBackfilledRows(ctx: MutationCtx): Promise<void> {
  const launchDay = await readLaunchDay(ctx);
  const rows = await ctx.db.query("adminDailyStats").collect();
  for (const row of rows) {
    if (row.ready) continue;
    if (launchDay && row.day >= launchDay) continue;
    await ctx.db.patch(row._id, { ready: true });
  }
}

export async function firstMissingDay(
  ctx: QueryCtx | MutationCtx,
  launchDay: string,
  yesterday: string,
): Promise<string | null> {
  for (let day = launchDay; day <= yesterday; day = shiftPacificDate(day, 1)) {
    const row = await loadDay(ctx, day);
    if (!row?.ready) return day;
  }
  return null;
}

export async function stripUserFromDailyStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  cursor: string | null,
  batchSize: number,
): Promise<{ isDone: boolean; continueCursor: string | null }> {
  const { page, isDone, continueCursor } = await ctx.db
    .query("adminDailyStats")
    .paginate({ cursor, numItems: batchSize });
  for (const row of page) {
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
  }
  return { isDone, continueCursor };
}

function toGroupingRow(row: Doc<"adminDailyStats">): AdminDailyRow {
  return {
    day: row.day,
    signups: row.signups,
    notes: row.notes,
    highlights: row.highlights,
    verseLinks: row.verseLinks,
    practiceTries: row.practiceTries,
    versesMemorized: row.versesMemorized,
    versesMastered: row.versesMastered,
    passagesMemorized: row.passagesMemorized,
    passagesMastered: row.passagesMastered,
    activeUserIds: row.activeUserIds,
    practiceUserIds: row.practiceUserIds,
    ...(row.visitorUserIds !== undefined
      ? { visitorUserIds: row.visitorUserIds }
      : {}),
  };
}

export async function readReadyPeriods(
  ctx: QueryCtx,
  grouping: AdminStatsGrouping,
  now: number,
): Promise<{
  launchDay: string;
  periods: AdminStatsPeriod[];
  latestIndex: number;
}> {
  const launchDay = (await readLaunchDay(ctx)) ?? pacificDateKey(now);
  const rows = await ctx.db
    .query("adminDailyStats")
    .withIndex("by_day")
    .collect();
  const ready = rows.filter((row) => row.ready).map(toGroupingRow);
  const periods = groupAdminDailyRows(ready, grouping);
  const today = pacificDateKey(now);
  return {
    launchDay,
    periods,
    latestIndex: latestPeriodIndex(periods, grouping, today),
  };
}
