import type { YirClock } from "./context";
import type { YirTry, YirVerseMemory } from "./types";

/**
 * Reconstructs each verse's memory history from its review log, since the
 * schema stores no `memorizedAt` / `masteredAt` yet.
 *
 * - Memorized: the first counted Review-mode try after Start over. A verse
 *   that is Memorized or Mastered with no such try falls back to its last
 *   Learn try at stage 3 (From memory).
 * - Mastered (only verses Mastered now): the first counted Review try after
 *   which the gap to the next Review try (or, for the latest, the current
 *   `intervalDays`) reached 30 days. The real scheduler isn't replayed: the
 *   log lacks the word count and held-try context it needs.
 * - Gap at a date: the time between the last counted Review try before the
 *   date and the next one; for the latest try, the current `intervalDays`.
 */

export const DAY = 86_400_000;
export const MASTERED_GAP_DAYS = 30;

export type MemorizedSource = "review" | "learn-fallback" | "before-year";

export type VerseHistory = {
  verse: YirVerseMemory;
  /** First counted try in the year, or null. */
  firstTryAt: number | null;
  /** When it reached Memorized, if it has (may be before the year). */
  memorizedAt: number | null;
  memorizedSource: MemorizedSource | null;
  /** Memorized inside this year. */
  memorizedThisYear: boolean;
  /** Estimated time it reached Mastered (only for verses Mastered now). */
  masteredAt: number | null;
  /** Review-mode tries (with the last pre-year try first, when known). */
  reviewPoints: number[];
  /** Started in Learn this year (no counted try before it). */
  startedThisYear: boolean;
};

function isReview(t: YirTry): boolean {
  return t.mode === "review";
}

export function buildVerseHistory(
  verse: YirVerseMemory,
  clock: YirClock,
): VerseHistory {
  const tries = [...verse.tries].sort((a, b) => a.t - b.t);
  const firstTryAt = tries[0]?.t ?? null;
  const inYear = (ts: number) => {
    const d = clock.day(ts);
    return d >= 0 && d < clock.days;
  };

  let memorizedAt: number | null = null;
  let memorizedSource: MemorizedSource | null = null;
  if (verse.firstReviewBeforeYearAt !== undefined) {
    memorizedAt = verse.firstReviewBeforeYearAt;
    memorizedSource = "before-year";
  } else {
    const firstReview = tries.find(isReview);
    if (firstReview) {
      memorizedAt = firstReview.t;
      memorizedSource = "review";
    } else if (verse.status === "reviewing" || verse.status === "mastered") {
      const learn3 = tries.filter((t) => t.mode === "learn" && t.stage >= 3);
      const last = learn3[learn3.length - 1];
      if (last) {
        memorizedAt = last.t;
        memorizedSource = "learn-fallback";
      } else if (verse.lastTryBeforeYearAt !== undefined) {
        memorizedAt = verse.lastTryBeforeYearAt;
        memorizedSource = "before-year";
      }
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
    memorizedSource === "learn-fallback" &&
    memorizedAt !== null &&
    !reviewPoints.includes(memorizedAt)
  ) {
    reviewPoints.unshift(memorizedAt);
  }

  let masteredAt: number | null = null;
  if (verse.status === "mastered" && reviewPoints.length > 0) {
    for (let i = 0; i < reviewPoints.length; i++) {
      const cur = reviewPoints[i] ?? 0;
      const next = reviewPoints[i + 1];
      const gapDays =
        next === undefined ? verse.intervalDays : (next - cur) / DAY;
      if (gapDays >= MASTERED_GAP_DAYS) {
        masteredAt = cur;
        break;
      }
    }
    masteredAt ??= reviewPoints[reviewPoints.length - 1] ?? null;
  }

  return {
    verse,
    firstTryAt,
    memorizedAt,
    memorizedSource,
    memorizedThisYear:
      memorizedAt !== null &&
      memorizedSource !== "before-year" &&
      inYear(memorizedAt),
    masteredAt,
    reviewPoints,
    startedThisYear:
      verse.lastTryBeforeYearAt === undefined &&
      verse.firstReviewBeforeYearAt === undefined &&
      firstTryAt !== null,
  };
}

/**
 * Days the verse could go between reviews as of `at`: null before it was
 * started, 0 while still learning, else the gap around that date.
 */
export function gapDaysAt(h: VerseHistory, at: number): number | null {
  const startedAt =
    h.verse.lastTryBeforeYearAt ??
    h.verse.firstReviewBeforeYearAt ??
    h.firstTryAt;
  if (startedAt === null || startedAt > at) return null;
  if (h.memorizedAt === null || h.memorizedAt > at) return 0;
  const pts = h.reviewPoints;
  let idx = -1;
  for (let i = 0; i < pts.length; i++) {
    if ((pts[i] ?? Infinity) <= at) idx = i;
    else break;
  }
  if (idx < 0) return 1;
  const cur = pts[idx] ?? at;
  const next = pts[idx + 1];
  if (next === undefined) return Math.max(1, h.verse.intervalDays);
  return Math.max(1, Math.round((next - cur) / DAY));
}

export type MemoryStatusAt = "learn" | "memo" | "mast";

export function statusAt(h: VerseHistory, at: number): MemoryStatusAt | null {
  const gap = gapDaysAt(h, at);
  if (gap === null) return null;
  if (gap === 0) return "learn";
  if (h.masteredAt !== null && h.masteredAt <= at) return "mast";
  return "memo";
}

/** Bands for "How long they hold", by minimum gap in days. */
export const HOLD_BANDS = [
  { min: 0, label: "Learning" },
  { min: 1, label: "1–6 days" },
  { min: 7, label: "1–2 weeks" },
  { min: 14, label: "2–4 weeks" },
  { min: 30, label: "1–2 months" },
  { min: 60, label: "2+ months" },
] as const;

export function holdBand(gapDays: number): number {
  let k = 0;
  HOLD_BANDS.forEach((b, i) => {
    if (gapDays >= b.min) k = i;
  });
  return k;
}

export const HOLD_THEN = [
  "every day",
  "every few days",
  "every week or two",
  "every few weeks",
  "about once a month",
  "every couple of months",
];

export const HOLD_NOW = [
  "a day",
  "a few days",
  "a week or two",
  "a few weeks",
  "a month or more",
  "two months or more",
];
