import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import {
  dismissYearInReviewModal,
  loadYearHighlights,
  loadYearInReviewState,
  loadYearLinks,
  loadYearMemory,
  loadYearNotes,
  markYearInReviewOpened,
} from "./lib/yearInReview";
import {
  heartValue,
  highlightValue,
  linkValue,
  noteValue,
  passageValue,
  verseMemoryValue,
} from "./lib/yearInReviewValues";
import { listYearsWithActivity, recheckYearStats } from "./lib/yearStats";
import { zonedYearRange } from "../src/lib/year-in-review/year-range";

/**
 * Year in review. Card queries are one per section so one heavy section
 * can't break the others. The client passes the year and its IANA time
 * zone; the year's bounds are local midnights in that zone. Aggregation
 * happens in `src/lib/year-in-review/`. Launch state lives on
 * `userYearInReview`; which years to list comes from `userYearStats`, which
 * the job in `yearStats.ts` builds.
 */

const yearArgs = { year: v.number(), timeZone: v.string() };

/** Notes created in the year, with their anchor refs and plain text. */
export const notes = query({
  args: yearArgs,
  returns: v.array(noteValue),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    return await loadYearNotes(ctx, userId, {
      year: args.year,
      viewerZone: args.timeZone,
      range: zonedYearRange(args.year, args.timeZone),
    });
  },
});

/** Verse links and @ links made in the year, resolved to both ends. */
export const links = query({
  args: yearArgs,
  returns: v.array(linkValue),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    return await loadYearLinks(ctx, userId, {
      year: args.year,
      viewerZone: args.timeZone,
      range: zonedYearRange(args.year, args.timeZone),
    });
  },
});

/** Highlights and hearts made in the year. */
export const highlights = query({
  args: yearArgs,
  returns: v.object({
    highlights: v.array(highlightValue),
    hearts: v.array(heartValue),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { highlights: [], hearts: [] };
    return await loadYearHighlights(ctx, userId, {
      year: args.year,
      viewerZone: args.timeZone,
      range: zonedYearRange(args.year, args.timeZone),
    });
  },
});

/** In-Memory verses and passages with their counted tries in the year. */
export const memory = query({
  args: yearArgs,
  returns: v.object({
    verses: v.array(verseMemoryValue),
    passages: v.array(passageValue),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { verses: [], passages: [] };
    return await loadYearMemory(ctx, userId, {
      year: args.year,
      viewerZone: args.timeZone,
      range: zonedYearRange(args.year, args.timeZone),
    });
  },
});

const yearStateValue = v.object({
  modalDismissed: v.boolean(),
  opened: v.boolean(),
});

/**
 * Completed/launched years with activity, newest first, capped at `maxYear`.
 * The app shell keeps this open all year, so it reads only the user's few
 * `userYearStats` rows, never their history. A year is absent until built.
 */
export const availableYears = query({
  args: {
    maxYear: v.number(),
    /** Unused. Tabs opened before the stats rows existed still send it. */
    timeZone: v.optional(v.string()),
  },
  returns: v.array(v.number()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    return await listYearsWithActivity(ctx, userId, args.maxYear);
  },
});

/**
 * Called when `year` opened to nothing. If it is still listed (its last item
 * was deleted), a background job counts again and unlists it if it is empty.
 */
export const recheckYear = mutation({
  args: { year: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await recheckYearStats(ctx, userId, args.year);
    return null;
  },
});

/** Whether this account dismissed the launch pop-up or opened this year. */
export const getYearState = query({
  args: { year: v.number() },
  returns: yearStateValue,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { modalDismissed: false, opened: false };
    return await loadYearInReviewState(ctx, userId, args.year);
  },
});

/** Close the launch pop-up for `year` without opening the recap. */
export const dismissModal = mutation({
  args: { year: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await dismissYearInReviewModal(ctx, userId, args.year, Date.now());
    return null;
  },
});

/**
 * Mark `year` opened (and dismissed if it wasn't). Opening a past year
 * does not change another year's row.
 */
export const markOpened = mutation({
  args: { year: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await markYearInReviewOpened(ctx, userId, args.year, Date.now());
    return null;
  },
});
