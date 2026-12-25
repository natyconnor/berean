import type { PaginationResult } from "convex/server";
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { DAY_MS } from "../../src/lib/day-time";
import {
  buildYearInReview,
  isEmptyYear,
} from "../../src/lib/year-in-review/model";
import { getMaxEligibleSettingsYear } from "../../src/lib/year-in-review/season";
import { widenCreatedAtRange } from "../../src/lib/year-in-review/stamp";
import type { YearInReviewInput } from "../../src/lib/year-in-review/types";
import { zonedYearRange } from "../../src/lib/year-in-review/year-range";
import { readUserTimeState } from "./dayStamp";
import {
  toYearInReviewHearts,
  toYearInReviewHighlights,
  toYearInReviewInlineLinks,
  toYearInReviewNotes,
  toYearInReviewPassages,
  toYearInReviewVerseLinks,
  toYearInReviewVerses,
  type YearBound,
} from "./yearInReview";
import {
  heartValue,
  highlightValue,
  linkValue,
  noteValue,
  passageValue,
  verseMemoryValue,
  yearStatsFields,
} from "./yearInReviewValues";

/**
 * `userYearStats`: one row of counts and references per user per year. The
 * functions that run the job are in `convex/yearStats.ts`.
 */

export const yearStatsValue = v.object(yearStatsFields);
export type YearStats = Infer<typeof yearStatsValue>;

/** Rows per page. Verses and passages also read their own tries. */
const PAGE_SIZES = {
  notes: 100,
  verseLinks: 200,
  noteInlineVerseLinks: 200,
  highlights: 500,
  savedVerses: 200,
  verseMemory: 25,
  passageMemory: 5,
};

export const yearSectionValue = v.union(
  v.literal("notes"),
  v.literal("verseLinks"),
  v.literal("noteInlineVerseLinks"),
  v.literal("highlights"),
  v.literal("savedVerses"),
  v.literal("verseMemory"),
  v.literal("passageMemory"),
);
type YearSection = Infer<typeof yearSectionValue>;
export const YEAR_SECTIONS = Object.keys(PAGE_SIZES) as YearSection[];

export const yearPageValue = v.object({
  notes: v.array(noteValue),
  links: v.array(linkValue),
  highlights: v.array(highlightValue),
  hearts: v.array(heartValue),
  verses: v.array(verseMemoryValue),
  passages: v.array(passageValue),
  timeZone: v.string(),
  /** Where the section's next page starts; null after the last one. */
  cursor: v.union(v.string(), v.null()),
});
export type YearPage = Infer<typeof yearPageValue>;

/** One page of what the user did in `year`, from one table. */
export async function readYearPage(
  ctx: QueryCtx,
  args: {
    userId: Id<"users">;
    year: number;
    section: YearSection;
    cursor: string | null;
  },
): Promise<YearPage> {
  const { userId, year, section, cursor } = args;
  // No viewer here: rows without a saved zone use the last one the user sent.
  const state = await readUserTimeState(ctx, userId);
  const timeZone = state?.lastTimeZone ?? state?.legacyTimeZone ?? "UTC";
  const bound: YearBound = {
    year,
    viewerZone: timeZone,
    range: zonedYearRange(year, timeZone),
  };
  const { start, end } = widenCreatedAtRange(bound.range);
  const pageOpts = { cursor, numItems: PAGE_SIZES[section] };
  const page = (
    result: PaginationResult<unknown>,
    items: Partial<YearPage>,
  ): YearPage => ({
    notes: [],
    links: [],
    highlights: [],
    hearts: [],
    verses: [],
    passages: [],
    ...items,
    timeZone,
    cursor: result.isDone ? null : result.continueCursor,
  });

  switch (section) {
    case "notes": {
      const result = await ctx.db
        .query("notes")
        .withIndex("by_userId_createdAt", (q) =>
          q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
        )
        .paginate(pageOpts);
      return page(result, {
        notes: await toYearInReviewNotes(ctx, userId, bound, result.page),
      });
    }
    case "verseLinks": {
      const result = await ctx.db
        .query("verseLinks")
        .withIndex("by_userId", (q) =>
          q
            .eq("userId", userId)
            .gte("_creationTime", start)
            .lt("_creationTime", end),
        )
        .paginate(pageOpts);
      return page(result, {
        links: await toYearInReviewVerseLinks(ctx, userId, bound, result.page),
      });
    }
    case "noteInlineVerseLinks": {
      const result = await ctx.db
        .query("noteInlineVerseLinks")
        .withIndex("by_userId", (q) =>
          q
            .eq("userId", userId)
            .gte("_creationTime", start)
            .lt("_creationTime", end),
        )
        .paginate(pageOpts);
      return page(result, {
        links: await toYearInReviewInlineLinks(ctx, userId, bound, result.page),
      });
    }
    case "highlights": {
      const result = await ctx.db
        .query("highlights")
        .withIndex("by_userId_createdAt", (q) =>
          q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
        )
        .paginate(pageOpts);
      return page(result, {
        highlights: await toYearInReviewHighlights(
          ctx,
          userId,
          bound,
          result.page,
        ),
      });
    }
    case "savedVerses": {
      const result = await ctx.db
        .query("savedVerses")
        .withIndex("by_userId_createdAt", (q) =>
          q.eq("userId", userId).gte("createdAt", start).lt("createdAt", end),
        )
        .paginate(pageOpts);
      return page(result, {
        hearts: await toYearInReviewHearts(ctx, userId, bound, result.page),
      });
    }
    case "verseMemory": {
      const result = await ctx.db
        .query("verseMemory")
        .withIndex("by_userId_inMemory", (q) =>
          q.eq("userId", userId).eq("inMemory", true),
        )
        .paginate(pageOpts);
      const reviews = await Promise.all(
        result.page.map((verse) =>
          ctx.db
            .query("verseMemoryReviews")
            .withIndex("by_verseMemoryId_createdAt", (q) =>
              q
                .eq("verseMemoryId", verse._id)
                .gte("createdAt", start)
                .lt("createdAt", end),
            )
            .collect(),
        ),
      );
      return page(result, {
        verses: await toYearInReviewVerses(
          ctx,
          userId,
          bound,
          result.page,
          reviews.flat(),
        ),
      });
    }
    case "passageMemory": {
      const result = await ctx.db
        .query("passageMemory")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .paginate(pageOpts);
      const reviews = await Promise.all(
        result.page.map((passage) =>
          ctx.db
            .query("passageReviews")
            .withIndex("by_packId", (q) => q.eq("packId", passage.packId))
            .collect(),
        ),
      );
      // A late save's row is newer than its try, so sort by when it happened.
      const inYear = reviews
        .flat()
        .filter((r) => r.createdAt >= start && r.createdAt < end)
        .sort((a, b) => a.createdAt - b.createdAt);
      return page(result, {
        passages: await toYearInReviewPassages(
          ctx,
          userId,
          bound,
          result.page,
          inYear,
        ),
      });
    }
  }
}

/** The same counts the recap shows, from the same builder. No text is kept. */
export function yearStatsFrom(input: YearInReviewInput): YearStats {
  const model = buildYearInReview(input);
  const { totals, memory, shelf, home, verse } = model;
  return {
    hasActivity: !isEmptyYear(model),
    notes: totals.notes,
    noteWords: totals.noteWords,
    highlights: totals.highlights,
    links: totals.links,
    hearts: totals.hearts,
    booksTouched: totals.booksTouched,
    memorizedVerses: totals.memorized,
    memorizedPassages: totals.passages,
    practiceTries: memory.tries.length,
    practiceDays: memory.practiceDays,
    topBooks: shelf.top,
    ...(home ? { topChapter: { book: home.book, chapter: home.chapter } } : {}),
    ...(verse
      ? {
          topVerse: {
            book: verse.book,
            chapter: verse.chapter,
            verse: verse.verse,
          },
        }
      : {}),
  };
}

async function readYearStats(
  ctx: QueryCtx,
  userId: Id<"users">,
  year: number,
): Promise<Doc<"userYearStats"> | null> {
  return await ctx.db
    .query("userYearStats")
    .withIndex("by_userId_year", (q) => q.eq("userId", userId).eq("year", year))
    .unique();
}

async function loadAllYearStats(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"userYearStats">[]> {
  return await ctx.db
    .query("userYearStats")
    .withIndex("by_userId_year", (q) => q.eq("userId", userId))
    .collect();
}

/** Built years with something to show, newest first, up to `maxYear`. */
export async function listYearsWithActivity(
  ctx: QueryCtx,
  userId: Id<"users">,
  maxYear: number,
): Promise<number[]> {
  const rows = await loadAllYearStats(ctx, userId);
  return rows
    .filter((row) => row.hasActivity && row.year <= maxYear)
    .map((row) => row.year)
    .sort((a, b) => b - a);
}

/** Replace the user's row for `year`. */
export async function saveYearStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  year: number,
  stats: YearStats,
  now: number,
): Promise<void> {
  // The account may have been deleted while the job was reading.
  if (!(await ctx.db.get(userId))) return;
  const row = { userId, year, builtAt: now, ...stats };
  const existing = await readYearStats(ctx, userId, year);
  if (existing) await ctx.db.replace(existing._id, row);
  else await ctx.db.insert("userYearStats", row);
}

/** Unlist a year the user has since emptied, keeping its final counts. */
export async function hideYear(
  ctx: MutationCtx,
  userId: Id<"users">,
  year: number,
): Promise<void> {
  const row = await readYearStats(ctx, userId, year);
  if (row?.hasActivity) await ctx.db.patch(row._id, { hasActivity: false });
}

/** Start {@link hideYear} for a listed `year`, if a fresh count is empty. */
export async function recheckYearStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  year: number,
): Promise<void> {
  const row = await readYearStats(ctx, userId, year);
  if (!row?.hasActivity) return;
  await ctx.scheduler.runAfter(0, internal.yearStats.buildYear, {
    userId,
    year,
    onlyHideIfEmpty: true,
  });
}

/** A day early, since the account's local date can be behind UTC. */
function firstYearOf(user: Doc<"users">): number {
  return new Date(user._creationTime - DAY_MS).getUTCFullYear();
}

/**
 * Start a build for each year the user should have stats for and doesn't:
 * from the account's first year to the newest one with a recap. Built years
 * are left alone, so a finished year keeps its final numbers.
 */
export async function buildMissingYears(
  ctx: MutationCtx,
  user: Doc<"users">,
  now: number,
): Promise<number> {
  const rows = await loadAllYearStats(ctx, user._id);
  const built = new Set(rows.map((row) => row.year));
  const newest = getMaxEligibleSettingsYear(new Date(now));
  let started = 0;
  for (let year = firstYearOf(user); year <= newest; year++) {
    if (built.has(year)) continue;
    await ctx.scheduler.runAfter(0, internal.yearStats.buildYear, {
      userId: user._id,
      year,
    });
    started += 1;
  }
  return started;
}

/**
 * Build all of the user's years again, after a bulk change to their history
 * (seeds, the in-Memory backfill). Always covers the newest year with a
 * recap, since seeded history can be older than the account.
 */
export async function rebuildYearStats(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
): Promise<void> {
  const user = await ctx.db.get(userId);
  if (!user) return;
  const newest = getMaxEligibleSettingsYear(new Date(now));
  for (let year = Math.min(firstYearOf(user), newest); year <= newest; year++) {
    await ctx.scheduler.runAfter(0, internal.yearStats.buildYear, {
      userId,
      year,
    });
  }
}
