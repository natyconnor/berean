import {
  isDueForLearning,
  isDueForReview,
  isLearningLocked,
  isReviewPhase,
  requiredRepsFor,
  type MemoryStatus,
} from "./memory-scheduler";

export type MemorySessionKind = "learning" | "practice" | "review";

export type MemorySessionLabel = "Learning" | "Practice" | "Review";

export interface MemorySessionCandidate {
  status?: MemoryStatus;
  dueAt?: number;
  lastReviewedAt?: number;
}

/**
 * Practice is optional extra recall for verses that have graduated from the
 * learning ladder. It never changes progress, so a due verse is left to Review
 * and can't be warmed up here first.
 */
export function isPracticeSessionCandidate(
  candidate: MemorySessionCandidate,
  now: number,
): boolean {
  return (
    candidate.status !== undefined &&
    isReviewPhase(candidate.status) &&
    !isReviewSessionCandidate(candidate, now)
  );
}

/** The due verses a Practice session left out, and where to review them. */
export interface DueInReview {
  count: number;
  reviewHref: string;
}

/**
 * Practice more: a single or pack verse in Learning whose step for today is
 * done (soft-locked). It is practice only, on the step it just cleared
 * ({@link practiceMoreStage}). Passages are not verse candidates, so they
 * never reach this.
 */
export function offersPracticeMore(
  candidate: MemorySessionCandidate,
  now: number,
): boolean {
  return (
    candidate.status === "learning" &&
    candidate.dueAt !== undefined &&
    isLearningLocked(
      {
        status: candidate.status,
        dueAt: candidate.dueAt,
        lastReviewedAt: candidate.lastReviewedAt,
      },
      now,
    )
  );
}

/**
 * The step a locked Learning verse cleared today: clearing a step moves the
 * verse up one, so it is the one below its current step.
 */
export function practiceMoreStage(learnStage: number): number {
  return Math.max(0, learnStage - 1);
}

/**
 * Banked reps behind Practice more's hints: those of the verse's last scored
 * try of that step today. Reps rise one pass at a time and the pass that
 * reaches the full count clears the step and locks the day, so that last try
 * was always made with one pass to go.
 */
export function practiceMoreReps(stage: number, wordCount?: number): number {
  return Math.max(0, requiredRepsFor(stage, wordCount) - 1);
}

/**
 * Review is the due queue: graduated verses whose `dueAt` has arrived.
 */
export function isReviewSessionCandidate(
  candidate: MemorySessionCandidate,
  now: number,
): boolean {
  if (candidate.status === undefined || candidate.dueAt === undefined) {
    return false;
  }
  return isDueForReview(
    {
      status: candidate.status,
      dueAt: candidate.dueAt,
    },
    now,
  );
}

/**
 * Pack / library CTA for a graduated verse: Review only when it is due.
 * Extra recall before then is Practice, matching pack-level Review vs Practice.
 */
export function reviewPhaseListAction(
  candidate: MemorySessionCandidate,
  now: number,
): "review" | "practice" {
  return isReviewSessionCandidate(candidate, now) ? "review" : "practice";
}

/**
 * An unscoped Learning session contains only started verses that are available
 * today. A scoped Learn CTA may also start a brand-new verse.
 */
export function isLearningSessionCandidate(
  candidate: MemorySessionCandidate,
  now: number,
  includeNew: boolean,
): boolean {
  if (candidate.status === undefined) return includeNew;
  if (candidate.status === "new") return includeNew;
  return isDueForLearning(
    {
      status: candidate.status,
      dueAt: candidate.dueAt ?? now,
      lastReviewedAt: candidate.lastReviewedAt,
    },
    now,
  );
}

export function isMemorySessionCandidate(
  candidate: MemorySessionCandidate,
  kind: MemorySessionKind,
  now: number,
  includeNew = false,
): boolean {
  if (kind === "learning") {
    return isLearningSessionCandidate(candidate, now, includeNew);
  }
  if (kind === "review") {
    return isReviewSessionCandidate(candidate, now);
  }
  return isPracticeSessionCandidate(candidate, now);
}

/** Something is memorized (`memoryStats`), so Extra practice has verses. */
export function hasMemorizedVerses(
  stats: { reviewing: number; mastered: number } | undefined,
): boolean {
  return stats !== undefined && stats.reviewing + stats.mastered > 0;
}

/**
 * Due items still waiting after this frozen queue is finished.
 *
 * Review snapshots `memoryStats.due` and the due-queue page at mount, then
 * skips those queries. Overflow is the due count beyond this page (the queue
 * is capped); it is not a live remaining-due scan.
 */
export function remainingDueAfterQueue(
  totalDue: number,
  queueLength: number,
): number {
  return Math.max(0, totalDue - queueLength);
}

/**
 * Whether this verse still has work left in the current session.
 *
 * Learning is rationed one band per day, so a verse drops out once it
 * soft-locks or graduates. Review stays on the verse when a close grade is
 * strong enough to retry (still due); once a grade reschedules it or lapses
 * it out of review, it is spent and the board should Continue to the next
 * due verse or the summary. Practice is optional extra recall with no ration,
 * so it never runs dry.
 */
export function hasSessionWorkLeft(
  kind: MemorySessionKind,
  progress: MemorySessionCandidate,
  now: number,
): boolean {
  if (kind === "practice") return true;
  if (kind === "review") return isReviewSessionCandidate(progress, now);
  if (progress.status === undefined) return false;
  return isLearningSessionCandidate(progress, now, true);
}
