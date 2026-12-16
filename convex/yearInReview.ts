import { v } from "convex/values";
import { query } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { passageStatusValidator } from "./lib/passageValues";
import {
  loadYearHighlights,
  loadYearLinks,
  loadYearMemory,
  loadYearNotes,
} from "./lib/yearInReview";
import { zonedYearRange } from "../src/lib/year-in-review/year-range";

/**
 * Year in review preview (behind the `yearInReview` flag). Read-only: one
 * query per section, so one heavy section can't break the others. The client
 * passes the year and its IANA time zone; the year's bounds are local
 * midnights in that zone. Aggregation happens in `src/lib/year-in-review/`.
 */

const yearArgs = { year: v.number(), timeZone: v.string() };

const refValue = v.object({
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
  scope: v.optional(v.literal("chapter")),
});

const noteValue = v.object({
  id: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  text: v.string(),
  refs: v.array(refValue),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

const linkValue = v.object({
  id: v.string(),
  a: refValue,
  b: refValue,
  createdAt: v.number(),
  source: v.union(v.literal("link"), v.literal("inline")),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

const highlightValue = v.object({
  id: v.string(),
  book: v.string(),
  chapter: v.number(),
  verse: v.number(),
  startOffset: v.number(),
  endOffset: v.number(),
  color: v.string(),
  createdAt: v.number(),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

const tryValue = v.object({
  t: v.number(),
  mode: v.union(
    v.literal("learn"),
    v.literal("review"),
    v.literal("deck"),
    v.literal("practice"),
  ),
  accuracy: v.number(),
  stage: v.number(),
  durationMs: v.optional(v.number()),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

const verseMemoryValue = v.object({
  id: v.string(),
  ref: refValue,
  status: v.union(
    v.literal("new"),
    v.literal("learning"),
    v.literal("reviewing"),
    v.literal("mastered"),
  ),
  learnStage: v.number(),
  intervalDays: v.number(),
  lapses: v.number(),
  createdAt: v.number(),
  startedOverAt: v.optional(v.number()),
  firstReviewBeforeYearAt: v.optional(v.number()),
  firstReviewBeforeYearLocalDate: v.optional(v.string()),
  firstReviewBeforeYearTimeZone: v.optional(v.string()),
  lastTryBeforeYearAt: v.optional(v.number()),
  lastTryBeforeYearLocalDate: v.optional(v.string()),
  lastTryBeforeYearTimeZone: v.optional(v.string()),
  tries: v.array(tryValue),
});

const passageValue = v.object({
  id: v.string(),
  name: v.string(),
  status: passageStatusValidator,
  pieces: v.array(
    v.object({
      book: v.string(),
      chapter: v.number(),
      startVerse: v.number(),
      endVerse: v.number(),
    }),
  ),
  intervalDays: v.number(),
  createdAt: v.number(),
  memorizedAt: v.optional(v.number()),
  tries: v.array(
    v.object({
      t: v.number(),
      kind: v.union(
        v.literal("rope"),
        v.literal("repair"),
        v.literal("review"),
        v.literal("frontier"),
      ),
      accuracy: v.number(),
      durationMs: v.optional(v.number()),
      localDate: v.optional(v.string()),
      timeZone: v.optional(v.string()),
    }),
  ),
});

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
    hearts: v.array(
      v.object({
        ref: refValue,
        createdAt: v.number(),
        localDate: v.optional(v.string()),
        timeZone: v.optional(v.string()),
      }),
    ),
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
