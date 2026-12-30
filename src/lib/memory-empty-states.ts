import {
  estimateMasteryDays,
  formatMasteryDuration,
  nextStepCopy,
  type NextStepSchedule,
} from "./memorize-plan";
import { dueInReviewLine } from "./memory-copy";
import type { GoalCard } from "./memory-goals";
import { formatNextReviewDay } from "./memory-today";
import { isLearningLocked, isReviewPhase } from "./memory-scheduler";

/**
 * What an empty Memory screen says, so it always ends with a next step:
 * when the next review is, what unlocks next, or what to start.
 */

export interface EmptyStateCopy {
  title: string;
  body: string | null;
}

/** When the soonest memorized verse or passage comes back after `now`, or `null`. */
export function soonestReviewAt(
  verses: readonly Pick<NextStepSchedule, "status" | "dueAt">[],
  now: number,
): number | null {
  let soonest: number | null = null;
  for (const verse of verses) {
    if (!isReviewPhase(verse.status) || verse.dueAt <= now) continue;
    if (soonest === null || verse.dueAt < soonest) soonest = verse.dueAt;
  }
  return soonest;
}

/** The learning verse whose next step opens soonest, or `null`. */
export function soonestLearningUnlock(
  verses: readonly NextStepSchedule[],
  now: number,
): NextStepSchedule | null {
  let soonest: NextStepSchedule | null = null;
  for (const verse of verses) {
    if (!isLearningLocked(verse, now)) continue;
    if (soonest === null || verse.dueAt < soonest.dueAt) soonest = verse;
  }
  return soonest;
}

/** Review with nothing due: when the next review is, if there is one. */
export function reviewEmptyCopy(
  nextReviewAt: number | null,
  now: number,
  timeZone?: string,
): EmptyStateCopy {
  const day = formatNextReviewDay(nextReviewAt, now, timeZone);
  if (day === null) return { title: "Nothing to review yet", body: null };
  return { title: "All caught up", body: `Your next review is ${day}.` };
}

export interface LearnEmptyCopy extends EmptyStateCopy {
  body: string;
  /** Nothing is waiting to unlock, so offer something new. */
  startSomethingNew: boolean;
}

/** A passage being learned, and when its next session opens. */
export interface PassageSession {
  title: string;
  nextDueAt: number;
}

/** The passage whose next learning session opens soonest, or `null`. */
export function soonestPassageSession(
  goals: readonly GoalCard[],
  now: number,
): PassageSession | null {
  let soonest: PassageSession | null = null;
  for (const goal of goals) {
    if (goal.kind !== "passage" || goal.status !== "building") continue;
    const { title, nextDueAt } = goal;
    if (nextDueAt === null || nextDueAt <= now) continue;
    if (soonest === null || nextDueAt < soonest.nextDueAt) {
      soonest = { title, nextDueAt };
    }
  }
  return soonest;
}

/** Learn with nothing open: what unlocks next, else start something new. */
export function learnEmptyCopy(
  unlock: NextStepSchedule | null,
  now: number,
  timeZone?: string,
  passage: PassageSession | null = null,
): LearnEmptyCopy {
  if (passage && (!unlock || passage.nextDueAt < unlock.dueAt)) {
    const day = formatNextReviewDay(passage.nextDueAt, now, timeZone);
    return {
      title: "Nothing new today",
      body: `Your next session on ${passage.title} is ${day}.`,
      startSomethingNew: false,
    };
  }
  return unlock
    ? {
        title: "Nothing new today",
        body: nextStepCopy(unlock, now, timeZone),
        startSomethingNew: false,
      }
    : {
        title: "Nothing new today",
        body: "Pick something new to memorize.",
        startSomethingNew: true,
      };
}

/** Practice before anything is memorized; `scopeLabel` names one verse. */
export function practiceEmptyCopy(scopeLabel?: string): EmptyStateCopy {
  return {
    title: "Nothing to practice yet",
    body: scopeLabel
      ? `Practice opens once ${scopeLabel} is memorized.`
      : "Practice opens once you've memorized your first verse.",
  };
}

/**
 * Practice with nothing to run because everything is due. `scopeLabel` names
 * one verse or passage.
 */
export function practiceAllDueCopy(
  dueCount: number,
  scopeLabel?: string,
): EmptyStateCopy {
  return {
    title: "Due for review",
    body: scopeLabel
      ? `${scopeLabel} is due, so it's in Review.`
      : dueInReviewLine(dueCount),
  };
}

export type LibraryView = "due" | "learning" | "memorized" | "mastered" | "all";

/** One line for an empty Library filter. */
export function libraryEmptyCopy(view: LibraryView): string {
  switch (view) {
    case "due":
      return "Nothing due today.";
    case "learning":
      return "Nothing in progress. Memorize a verse to start.";
    case "memorized":
      return "Verses show up here once they finish learning.";
    case "mastered":
      // The same one-verse estimate as the Memorize sheet's mastery line.
      return `Nothing mastered yet. Mastery comes after ${formatMasteryDuration(
        estimateMasteryDays({ mode: "verse", verseCount: 1 }),
        { short: true },
      )} of short reviews.`;
    case "all":
      return "Memorize a verse to see it here.";
  }
}
