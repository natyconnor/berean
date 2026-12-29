import {
  EASE_START,
  MASTERED_INTERVAL_DAYS,
  MAX_LEARN_STAGE,
  REVIEW_DAILY_INTERVAL_DAYS,
  exactReviewsUntilMastered,
  requiredRepsFor,
  reviewingPathStartEase,
  type MemoryStatus,
} from "./memory-scheduler";

/**
 * The learning phase fills the ring from 0 up to (but not reaching) this
 * ceiling; the reviewing band takes over from 0.5 upward, so a graduating verse
 * flows continuously from learning into reviewing.
 */
export const LEARNING_RING_CEILING = 0.5;

/**
 * How far along the four-band learning journey a verse is, as a fraction in
 * `[0, 1]`. Progress is counted in exact reps across every band, so each
 * successful qualifying check fills the same amount of the bar (1 / total
 * required reps for this verse length). Cleared earlier bands count as fully
 * banked; the current band contributes its banked `stageReps`.
 *
 * When `wordCount` is provided, Guided and Challenge required-rep counts are
 * length-adjusted via {@link requiredRepsFor}, so the bar matches the card and
 * the server exactly.
 *
 * Graduating out of learning (`reviewing` / `mastered`) is a full journey: the
 * scheduler resets `stageReps` to 0 on graduation while leaving `learnStage` at
 * From Memory, so without `status` the bar would incorrectly drop back to the
 * From Memory floor.
 *
 * Pure: no React, no `Date.now()`.
 */
export function learningJourneyFraction(
  learnStage: number,
  stageReps: number,
  wordCount?: number,
  status?: MemoryStatus,
): number {
  if (status === "reviewing" || status === "mastered") return 1;

  const clampedStage = Math.max(0, Math.min(MAX_LEARN_STAGE, learnStage));
  const bankedOnCurrent = Math.max(0, stageReps);

  let totalRequired = 0;
  let completed = 0;
  for (let stage = 0; stage <= MAX_LEARN_STAGE; stage += 1) {
    const required = Math.max(1, requiredRepsFor(stage, wordCount));
    totalRequired += required;
    if (stage < clampedStage) {
      completed += required;
    } else if (stage === clampedStage) {
      completed += Math.min(required, bankedOnCurrent);
    }
  }

  if (totalRequired === 0) return 0;
  return Math.max(0, Math.min(1, completed / totalRequired));
}

/**
 * Fill fraction for the session progress bar that is on screen right now.
 *
 * Learning and mastery are separate bars, each on its own 0–100% scale:
 * - While learning (or not yet started), the bar is {@link learningJourneyFraction}
 *   and reaches 100% when the verse is fully learned.
 * - Once reviewing, a new bar starts at 0. Each exact on the path to mastered
 *   fills an equal share, estimated from the current interval, banked
 *   `stageReps`, and ease. Interval {@link MASTERED_INTERVAL_DAYS}+ is 100%.
 * - Mastered is a full mastery bar.
 *
 * The heart ring still compresses both phases onto one circle via
 * {@link LEARNING_RING_CEILING}. This helper does not.
 *
 * `wordCount` is required so every surface passes the verse's real length:
 * leaving it out falls back to the short-verse rep minima, and the same verse
 * would read a different learned percent on different surfaces. Pass
 * `undefined` only where the bar can't be learning (it has no effect there).
 *
 * Pure: no React, no `Date.now()`.
 */
export function memoryProgressFraction(
  status: MemoryStatus | undefined,
  learnStage: number,
  stageReps: number,
  intervalDays: number,
  wordCount: number | undefined,
  ease = EASE_START,
): number {
  if (status === "mastered") return 1;
  if (status === "reviewing") {
    return reviewingProgressFraction(intervalDays, stageReps, ease);
  }
  return learningJourneyFraction(learnStage, stageReps, wordCount, status);
}

function reviewingProgressFraction(
  intervalDays: number,
  stageReps: number,
  ease: number,
): number {
  if (intervalDays >= MASTERED_INTERVAL_DAYS) return 1;
  const remaining = exactReviewsUntilMastered({
    intervalDays,
    ease,
    stageReps,
  });
  const total = exactReviewsUntilMastered({
    intervalDays: REVIEW_DAILY_INTERVAL_DAYS,
    ease: reviewingPathStartEase(intervalDays, ease),
    stageReps: 0,
  });
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, (total - remaining) / total));
}

/**
 * Map a verse's memory state to a mastery-ring fill fraction in `[0, 1]`, used
 * to draw a subtle progress ring around the heart in the reader.
 *
 * Mapping (documented in docs/study-mode.md):
 * - `new` → 0 — no ring; the heart reads as "saved, not yet started".
 * - `learning` → 0…<0.5 — grows across the learn ladder as bands clear and reps
 *   bank, using `learnStage` + `stageReps` against each band's required reps
 *   ({@link requiredRepsFor}) so it approaches, but stays below, the reviewing
 *   floor.
 * - `reviewing` → 0.5…0.9 — the same per-exact reviewing path as
 *   {@link memoryProgressFraction}, mapped into this band.
 * - `mastered` → 1 (full) — interval has reached the mastered threshold.
 *
 * `wordCount` sets the required reps while learning, as in
 * {@link memoryProgressFraction}. Without it, a long verse's ring stalls.
 *
 * Pure: no React, no `Date.now()`. `learnStage` / `stageReps` default to 0 so
 * callers without that data (or with legacy rows) degrade gracefully.
 */
export function masteryRingFraction(
  status: MemoryStatus,
  intervalDays: number,
  learnStage = 0,
  stageReps = 0,
  ease = EASE_START,
  wordCount?: number,
): number {
  switch (status) {
    case "mastered":
      return 1;
    case "reviewing": {
      const t = reviewingProgressFraction(intervalDays, stageReps, ease);
      return 0.5 + t * 0.4;
    }
    case "learning":
      // The heart ring compresses learning into the first half so reviewing
      // can continue from 0.5. The session progress bar is a separate 0–100%
      // scale and does not use this ceiling.
      return (
        learningJourneyFraction(learnStage, stageReps, wordCount) *
        LEARNING_RING_CEILING
      );
    case "new":
      return 0;
    default:
      return 0;
  }
}
