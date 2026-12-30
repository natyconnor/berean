import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import {
  countDayEvents,
  countPassageStagesPage,
  countVerseStagesPage,
  copyVisitsForDay,
  firstMissingDay,
  isAdminStatsAllowed,
  markDayReady,
  readLaunchDay,
  readReadyPeriods,
  requireAdminStatsAccess,
} from "./lib/adminStats";
import { seedPreviewAdminHistory } from "./lib/adminStatsSeed";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { pacificDateKey, shiftPacificDate } from "../src/lib/admin-stats";

const groupingValue = v.union(
  v.literal("day"),
  v.literal("week"),
  v.literal("month"),
);

const periodValue = v.object({
  key: v.string(),
  signups: v.number(),
  notes: v.number(),
  highlights: v.number(),
  verseLinks: v.number(),
  practiceTries: v.number(),
  versesMemorized: v.number(),
  versesMastered: v.number(),
  passagesMemorized: v.number(),
  passagesMastered: v.number(),
  activeUsers: v.number(),
  practiceUsers: v.number(),
  visitors: v.union(v.number(), v.null()),
});

const MEMORY_BATCH = 15;
const fillPhaseValue = v.union(
  v.literal("events"),
  v.literal("verses"),
  v.literal("passages"),
  v.literal("visits"),
);

export const isAllowed = query({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => await isAdminStatsAllowed(ctx),
});

export const get = query({
  args: {
    grouping: groupingValue,
    now: v.number(),
  },
  returns: v.object({
    launchDay: v.string(),
    grouping: groupingValue,
    periods: v.array(periodValue),
    latestIndex: v.number(),
  }),
  handler: async (ctx, args) => {
    await requireAdminStatsAccess(ctx);
    const grouped = await readReadyPeriods(ctx, args.grouping, args.now);
    return {
      launchDay: grouped.launchDay,
      grouping: args.grouping,
      periods: grouped.periods,
      latestIndex: grouped.latestIndex,
    };
  },
});

export const recordVisit = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const day = pacificDateKey(Date.now());
    const existing = await ctx.db
      .query("adminDailyVisits")
      .withIndex("by_userId_day", (q) => q.eq("userId", userId).eq("day", day))
      .collect();
    if (existing.length > 0) {
      for (const extra of existing.slice(1)) {
        await ctx.db.delete(extra._id);
      }
      return null;
    }
    await ctx.db.insert("adminDailyVisits", { userId, day });
    const all = await ctx.db
      .query("adminDailyVisits")
      .withIndex("by_userId_day", (q) => q.eq("userId", userId).eq("day", day))
      .collect();
    for (const extra of all.slice(1)) {
      await ctx.db.delete(extra._id);
    }
    return null;
  },
});

async function clearUnreadyDay(ctx: MutationCtx, day: string): Promise<void> {
  const row = await ctx.db
    .query("adminDailyStats")
    .withIndex("by_day", (q) => q.eq("day", day))
    .unique();
  if (row && !row.ready) await ctx.db.delete(row._id);
}

/**
 * Fills every missing completed Pacific day from launch through yesterday.
 * Never rewrites a ready row.
 */
export const fillMissingDays = internalMutation({
  args: {
    day: v.optional(v.string()),
    phase: v.optional(fillPhaseValue),
    cursor: v.optional(v.union(v.string(), v.null())),
    now: v.optional(v.number()),
  },
  returns: v.object({
    didWork: v.boolean(),
    day: v.union(v.string(), v.null()),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const launchDay = await readLaunchDay(ctx);
    if (!launchDay) {
      return { didWork: false, day: null, isDone: true };
    }
    const today = pacificDateKey(now);
    const yesterday = shiftPacificDate(today, -1);
    const day = args.day ?? (await firstMissingDay(ctx, launchDay, yesterday));
    if (!day || day > yesterday) {
      return { didWork: false, day: null, isDone: true };
    }

    const existing = await ctx.db
      .query("adminDailyStats")
      .withIndex("by_day", (q) => q.eq("day", day))
      .unique();
    if (existing?.ready) {
      await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
        now,
      });
      return { didWork: false, day, isDone: false };
    }

    const phase = args.phase ?? "events";
    if (phase === "events") {
      await clearUnreadyDay(ctx, day);
      await countDayEvents(ctx, day);
      await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
        day,
        phase: "verses",
        cursor: null,
        now,
      });
      return { didWork: true, day, isDone: false };
    }

    if (phase === "verses") {
      const page = await countVerseStagesPage(
        ctx,
        day,
        null,
        args.cursor ?? null,
        now,
        MEMORY_BATCH,
      );
      if (!page.isDone) {
        await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
          day,
          phase: "verses",
          cursor: page.continueCursor,
          now,
        });
        return { didWork: true, day, isDone: false };
      }
      await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
        day,
        phase: "passages",
        cursor: null,
        now,
      });
      return { didWork: true, day, isDone: false };
    }

    if (phase === "passages") {
      const page = await countPassageStagesPage(
        ctx,
        day,
        null,
        args.cursor ?? null,
        MEMORY_BATCH,
      );
      if (!page.isDone) {
        await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
          day,
          phase: "passages",
          cursor: page.continueCursor,
          now,
        });
        return { didWork: true, day, isDone: false };
      }
      await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
        day,
        phase: "visits",
        now,
      });
      return { didWork: true, day, isDone: false };
    }

    await copyVisitsForDay(ctx, day);
    await markDayReady(ctx, day);
    await ctx.scheduler.runAfter(0, internal.adminStats.fillMissingDays, {
      now,
    });
    return { didWork: true, day, isDone: false };
  },
});

/** Preview-only sample rows so the graphs have lines. Refused on production. */
export const seedPreviewHistory = internalMutation({
  args: { now: v.optional(v.number()) },
  returns: v.object({ seeded: v.boolean(), days: v.number() }),
  handler: async (ctx, args) => {
    return await seedPreviewAdminHistory(ctx, args.now ?? Date.now());
  },
});
