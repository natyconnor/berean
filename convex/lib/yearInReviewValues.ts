import { v } from "convex/values";
import { verseRefValue as refValue } from "./noteContent";
import {
  memoryStatusValidator,
  passageAttemptKindValidator,
  passageStatusValidator,
  verseAttemptModeValidator,
  verseSpanValidator,
} from "./passageValues";

/**
 * Validators for the raw shapes in `src/lib/year-in-review/types.ts`, shared
 * by the page's queries (`yearInReview.ts`) and the stats job (`yearStats.ts`).
 */

export const noteValue = v.object({
  id: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  text: v.string(),
  refs: v.array(refValue),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

export const linkValue = v.object({
  id: v.string(),
  a: refValue,
  b: refValue,
  createdAt: v.number(),
  source: v.union(v.literal("link"), v.literal("inline")),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

export const highlightValue = v.object({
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

export const heartValue = v.object({
  ref: refValue,
  createdAt: v.number(),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

const tryValue = v.object({
  t: v.number(),
  mode: verseAttemptModeValidator,
  accuracy: v.number(),
  stage: v.number(),
  durationMs: v.optional(v.number()),
  localDate: v.optional(v.string()),
  timeZone: v.optional(v.string()),
});

export const verseMemoryValue = v.object({
  id: v.string(),
  ref: refValue,
  status: memoryStatusValidator,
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
  firstReviewAfterYearAt: v.optional(v.number()),
  learningAfterYear: v.optional(v.boolean()),
  tries: v.array(tryValue),
});

export const passageValue = v.object({
  id: v.string(),
  name: v.string(),
  status: passageStatusValidator,
  pieces: v.array(verseSpanValidator),
  intervalDays: v.number(),
  createdAt: v.number(),
  memorizedAt: v.optional(v.number()),
  memorizedLocalDate: v.optional(v.string()),
  memorizedTimeZone: v.optional(v.string()),
  tries: v.array(
    v.object({
      t: v.number(),
      kind: passageAttemptKindValidator,
      accuracy: v.number(),
      durationMs: v.optional(v.number()),
      localDate: v.optional(v.string()),
      timeZone: v.optional(v.string()),
    }),
  ),
});

/** The counts and references kept per user per year (`userYearStats`). */
export const yearStatsFields = {
  /** At least 3 of the 12 repeated-activity slides, so the year is listed. */
  hasActivity: v.boolean(),
  notes: v.number(),
  noteWords: v.number(),
  highlights: v.number(),
  links: v.number(),
  hearts: v.number(),
  booksTouched: v.number(),
  memorizedVerses: v.number(),
  memorizedPassages: v.number(),
  practiceTries: v.number(),
  practiceDays: v.number(),
  /** Up to three, by notes, or by memorized verses in a year with no notes. */
  topBooks: v.array(v.string()),
  /** Most notes. Absent when no chapter has at least three, as on the recap. */
  topChapter: v.optional(v.object({ book: v.string(), chapter: v.number() })),
  /** The recap's verse of the year. */
  topVerse: v.optional(
    v.object({ book: v.string(), chapter: v.number(), verse: v.number() }),
  ),
};
