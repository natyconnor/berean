import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import {
  hideYear,
  readYearPage,
  saveYearStats,
  YEAR_SECTIONS,
  yearPageValue,
  yearSectionValue,
  yearStatsFrom,
  yearStatsValue,
  type YearPage,
} from "./lib/yearStats";
import { DAY_MS } from "../src/lib/day-time";
import type { YearInReviewInput } from "../src/lib/year-in-review/types";

/**
 * The background job behind `userYearStats`. `crons.ts` runs `refreshAll`
 * each night in December, ending December 31;
 * `migrations:backfillYearStats` builds earlier years after a deploy.
 */

const USERS_PER_BATCH = 100;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 60_000;

/**
 * Rebuild every user's stats for the year in progress. The year is the one a
 * day ago, so the last run, which lands on January 1 in UTC, still closes the
 * old year; later batches are passed the year the first one picked.
 */
export const refreshAll = internalMutation({
  args: {
    year: v.optional(v.number()),
    cursor: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const year = args.year ?? new Date(Date.now() - DAY_MS).getUTCFullYear();
    const users = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: USERS_PER_BATCH });
    for (const user of users.page) {
      await ctx.scheduler.runAfter(0, internal.yearStats.buildYear, {
        userId: user._id,
        year,
      });
    }
    if (!users.isDone) {
      await ctx.scheduler.runAfter(0, internal.yearStats.refreshAll, {
        year,
        cursor: users.continueCursor,
      });
    }
    return null;
  },
});

/**
 * Count one user's year, a page of rows at a time, and save it. With
 * `onlyHideIfEmpty`, only unlist the year if it no longer qualifies.
 * Convex doesn't retry actions, so a failed build schedules itself again.
 */
export const buildYear = internalAction({
  args: {
    userId: v.id("users"),
    year: v.number(),
    onlyHideIfEmpty: v.optional(v.boolean()),
    attempt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const { userId, year } = args;
    try {
      const input: YearInReviewInput = {
        year,
        timeZone: "UTC",
        now: Date.now(),
        notes: [],
        links: [],
        highlights: [],
        hearts: [],
        memory: { verses: [], passages: [] },
        texts: new Map(),
      };
      for (const section of YEAR_SECTIONS) {
        let cursor: string | null = null;
        do {
          const page: YearPage = await ctx.runQuery(
            internal.yearStats.readPage,
            { userId, year, section, cursor },
          );
          input.timeZone = page.timeZone;
          input.notes.push(...page.notes);
          input.links.push(...page.links);
          input.highlights.push(...page.highlights);
          input.hearts.push(...page.hearts);
          input.memory.verses.push(...page.verses);
          input.memory.passages.push(...page.passages);
          cursor = page.cursor;
        } while (cursor !== null);
      }
      const stats = yearStatsFrom(input);
      if (!args.onlyHideIfEmpty) {
        await ctx.runMutation(internal.yearStats.save, { userId, year, stats });
      } else if (!stats.hasActivity) {
        await ctx.runMutation(internal.yearStats.hide, { userId, year });
      }
    } catch (error) {
      const attempt = args.attempt ?? 1;
      if (attempt >= MAX_ATTEMPTS) throw error;
      console.warn("yearStats:buildYear failed, trying again", error);
      await ctx.scheduler.runAfter(
        RETRY_DELAY_MS * attempt,
        internal.yearStats.buildYear,
        { ...args, attempt: attempt + 1 },
      );
    }
    return null;
  },
});

export const readPage = internalQuery({
  args: {
    userId: v.id("users"),
    year: v.number(),
    section: yearSectionValue,
    cursor: v.union(v.string(), v.null()),
  },
  returns: yearPageValue,
  handler: async (ctx, args) => await readYearPage(ctx, args),
});

export const save = internalMutation({
  args: {
    userId: v.id("users"),
    year: v.number(),
    stats: yearStatsValue,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await saveYearStats(ctx, args.userId, args.year, args.stats, Date.now());
    return null;
  },
});

export const hide = internalMutation({
  args: { userId: v.id("users"), year: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await hideYear(ctx, args.userId, args.year);
    return null;
  },
});
