import { calendarDaysBetween, localDateInYear, stampLocalDate } from "./stamp";
import type { YearInReviewClock } from "./context";
import type {
  YearInReviewPassage,
  YearInReviewTry,
  YearInReviewVerseMemory,
} from "./types";

/**
 * Reconstructs each verse's memory history from its review log, since the
 * schema stores no `memorizedAt` / `masteredAt` yet.
 *
 * - Memorized: the graduating From-memory Learn try (last `learn` at stage
 *   3 on or before the first counted Review try, or last such Learn try
 *   when the verse is already Memorized/Mastered with no Review). Falls
 *   back to the first counted Review try when no stage-3 Learn try exists.
 *   A verse still in Learning with no Review is unmemorized, and so is one
 *   whose next try after a past year was still a Learn try.
 * - Mastered (only verses Mastered now): the first counted Review try after
 *   which the gap to the next Review try (or, for the latest, the current
 *   `intervalDays`) reached 30 days, counted in calendar days because that is
 *   how the scheduler sets a due date. A past year ends with the gap to the
 *   first Review after it; when no gap reached 30 days, the verse was
 *   Mastered later. The real scheduler isn't replayed: the log lacks the word
 *   count and held-try context it needs.
 */

const MASTERED_GAP_DAYS = 30;

export type MemorizedSource = "learn" | "review" | "before-year";

export type VerseHistory = {
  verse: YearInReviewVerseMemory;
  /** First counted try in the year, or null. */
  firstTryAt: number | null;
  /** Local calendar date of the first counted try (`YYYY-MM-DD`). */
  firstTryDate: string | null;
  /** When it reached Memorized, if it has (may be before the year). */
  memorizedAt: number | null;
  memorizedDate: string | null;
  memorizedSource: MemorizedSource | null;
  /** Memorized inside this year. */
  memorizedThisYear: boolean;
  /** Mastered by the end of the year, or by now in the current one. */
  mastered: boolean;
  /** Estimated time it reached Mastered (only for verses Mastered now). */
  masteredAt: number | null;
  masteredDate: string | null;
  /** Mastered inside this year. */
  masteredThisYear: boolean;
  /** Review-mode tries (with the last pre-year try first, when known). */
  reviewPoints: number[];
  /** Started in Learn this year (no counted try before it). */
  startedThisYear: boolean;
};

function isReview(t: YearInReviewTry): boolean {
  return t.mode === "review";
}

function isLearn3(t: YearInReviewTry): boolean {
  return t.mode === "learn" && t.stage >= 3;
}

function stampTry(
  item: {
    t: number;
    localDate?: string;
    timeZone?: string;
  },
  clock: YearInReviewClock,
): string {
  return stampLocalDate(item, clock.timeZone);
}

function beforeYearStamp(
  at: number | undefined,
  localDate: string | undefined,
  timeZone: string | undefined,
): { t: number; localDate?: string; timeZone?: string } | null {
  if (at === undefined) return null;
  return {
    t: at,
    ...(localDate !== undefined ? { localDate } : {}),
    ...(timeZone !== undefined ? { timeZone } : {}),
  };
}

function stampTimestamp(
  ts: number,
  tries: YearInReviewTry[],
  clock: YearInReviewClock,
  extra: { t: number; localDate?: string; timeZone?: string } | null,
): string {
  const hit = tries.find((t) => t.t === ts);
  if (hit) return stampTry(hit, clock);
  if (extra && extra.t === ts) return stampTry(extra, clock);
  return stampTry({ t: ts }, clock);
}

export function buildVerseHistory(
  verse: YearInReviewVerseMemory,
  clock: YearInReviewClock,
): VerseHistory {
  const tries = [...verse.tries].sort((a, b) => a.t - b.t);
  const firstTry = tries[0];
  const firstTryAt = firstTry?.t ?? null;
  const firstTryDate = firstTry ? stampTry(firstTry, clock) : null;
  const lastBefore = beforeYearStamp(
    verse.lastTryBeforeYearAt,
    verse.lastTryBeforeYearLocalDate,
    verse.lastTryBeforeYearTimeZone,
  );

  let memorizedAt: number | null = null;
  let memorizedSource: MemorizedSource | null = null;
  let memorizedDate: string | null = null;
  if (verse.firstReviewBeforeYearAt !== undefined) {
    memorizedAt = verse.firstReviewBeforeYearAt;
    memorizedSource = "before-year";
    memorizedDate = stampTry(
      {
        t: verse.firstReviewBeforeYearAt,
        ...(verse.firstReviewBeforeYearLocalDate !== undefined
          ? { localDate: verse.firstReviewBeforeYearLocalDate }
          : {}),
        ...(verse.firstReviewBeforeYearTimeZone !== undefined
          ? { timeZone: verse.firstReviewBeforeYearTimeZone }
          : {}),
      },
      clock,
    );
  } else {
    const firstReview = tries.find(isReview);
    const learn3 = tries.filter(isLearn3);
    // `status` is today's: a past year's verse may have been learned later.
    const memorizedByYearEnd =
      (verse.status === "reviewing" || verse.status === "mastered") &&
      verse.learningAfterYear !== true;
    const graduatingLearn = firstReview
      ? learn3.filter((t) => t.t <= firstReview.t).at(-1)
      : memorizedByYearEnd
        ? learn3.at(-1)
        : undefined;
    if (graduatingLearn) {
      memorizedAt = graduatingLearn.t;
      memorizedSource = "learn";
      memorizedDate = stampTry(graduatingLearn, clock);
    } else if (firstReview) {
      memorizedAt = firstReview.t;
      memorizedSource = "review";
      memorizedDate = stampTry(firstReview, clock);
    } else if (memorizedByYearEnd && lastBefore) {
      memorizedAt = lastBefore.t;
      memorizedSource = "before-year";
      memorizedDate = stampTry(lastBefore, clock);
    }
  }

  const reviewPoints: number[] = [];
  if (
    memorizedSource === "before-year" &&
    verse.lastTryBeforeYearAt !== undefined
  ) {
    reviewPoints.push(verse.lastTryBeforeYearAt);
  }
  for (const t of tries) {
    if (isReview(t) && (memorizedAt === null || t.t >= memorizedAt)) {
      reviewPoints.push(t.t);
    }
  }
  if (
    memorizedSource === "learn" &&
    memorizedAt !== null &&
    !tries.some(isReview) &&
    !reviewPoints.includes(memorizedAt)
  ) {
    reviewPoints.unshift(memorizedAt);
  }

  const dateOf = (ts: number) => stampTimestamp(ts, tries, clock, lastBefore);
  let masteredAt: number | null = null;
  if (verse.status === "mastered" && reviewPoints.length > 0) {
    for (let i = 0; i < reviewPoints.length; i++) {
      const cur = reviewPoints[i] ?? 0;
      const next = reviewPoints[i + 1] ?? verse.firstReviewAfterYearAt;
      const gapDays =
        next === undefined
          ? verse.intervalDays
          : calendarDaysBetween(dateOf(cur), dateOf(next));
      if (gapDays >= MASTERED_GAP_DAYS) {
        masteredAt = cur;
        break;
      }
    }
    if (verse.firstReviewAfterYearAt === undefined) {
      masteredAt ??= reviewPoints[reviewPoints.length - 1] ?? null;
    }
  }

  const masteredDate = masteredAt === null ? null : dateOf(masteredAt);

  return {
    verse,
    firstTryAt,
    firstTryDate,
    memorizedAt,
    memorizedDate,
    memorizedSource,
    memorizedThisYear:
      memorizedDate !== null &&
      memorizedSource !== "before-year" &&
      localDateInYear(memorizedDate, clock.year),
    mastered:
      verse.status === "mastered" &&
      (masteredAt !== null || verse.firstReviewAfterYearAt === undefined),
    masteredAt,
    masteredDate,
    masteredThisYear:
      verse.status === "mastered" &&
      masteredDate !== null &&
      localDateInYear(masteredDate, clock.year),
    reviewPoints,
    startedThisYear:
      verse.lastTryBeforeYearAt === undefined &&
      verse.firstReviewBeforeYearAt === undefined &&
      firstTryAt !== null,
  };
}

/**
 * Whether a passage was Mastered by the end of the year, or is by now in the
 * current one. Same rule as a verse: Mastered now, and in a past year only once
 * a gap between Reviews, up to the first after the year, reached 30 days.
 */
export function passageMasteredByYearEnd(
  passage: YearInReviewPassage,
  clock: YearInReviewClock,
): boolean {
  if (passage.status !== "mastered") return false;
  if (passage.firstReviewAfterYearAt === undefined) return true;
  const dates = passage.tries
    .filter((t) => t.kind === "review")
    .map((t) => stampTry(t, clock));
  dates.push(stampTry({ t: passage.firstReviewAfterYearAt }, clock));
  return dates.some(
    (date, i) =>
      i > 0 && calendarDaysBetween(dates[i - 1], date) >= MASTERED_GAP_DAYS,
  );
}
