import { REFRESH_SAVE_ERROR } from "@/lib/memory-copy";
import {
  LEARN_PROGRESS_ACCURACY,
  isLearningProgressAttempt,
  isReviewPhase,
  requiredRepsFor,
  type MemorySchedule,
  type MemoryStatus,
} from "@/lib/memory-scheduler";
import {
  previewNextSchedule,
  type MemoryScheduleSnapshot,
} from "@/lib/memory-schedule-preview";
import { nextReviewResultLine } from "@/lib/review-session-attempts";
import { countVerseWords, type HintStage } from "@/lib/verse-hint";
import type { CompositePassageSegment } from "@/hooks/use-esv-composite-passage";

import {
  fromMemoryPromptLine,
  isFromMemoryLearning,
} from "../../study/from-memory-messages";
import type { VerseAttemptQuality } from "../../study/study-attempt-quality";
import type { CardReference } from "../../study/study-card-model";
import type { JourneyBarFill } from "./learning-journey-bar";
import { currentStageStep, PRACTICE_STAGES } from "./practice-stages";
import type {
  VerseRefresherKind,
  VerseRefresherPhase,
} from "./use-verse-refresher";

/*
 * State and display rules for one practice card (`PracticeCard`).
 *
 * The reducer holds what the learner did on the card: the answer, the checked
 * try, and how its save went. `practiceCardView` turns that plus the card's
 * props into the flags the card renders, so the rules for which button or line
 * shows live here and can be tested without rendering.
 */

/** One pack member's line under a Review together result. */
export interface PackMemberResult {
  reference: CardReference;
  from: JourneyBarFill;
  next: MemorySchedule;
  wordCount: number | undefined;
}

/**
 * The context of a checked try, frozen at Check. Saving the try can
 * reschedule the verse (a bad miss drops it to Learning, a saved review makes
 * it not due), which would otherwise flip these mid-result.
 */
export interface CheckedTry {
  practiceOnly: boolean;
  /** Counted as today's review from memory. */
  counted: boolean;
  /** A due Practice try saved as the review. */
  practiceReview: boolean;
  /**
   * "First letters · N of M today" for the step just finished, while the
   * journey bar already shows the banked rep.
   */
  goalLabel: string | null;
}

/** "Refresh it first": decided at the first keystroke, then fixed. */
export type StaleCue = "pending" | "shown" | "off";

export interface PracticeCardState {
  answer: string;
  /** Set from Check until the learner moves on; null while typing. */
  checked: CheckedTry | null;
  saveError: string | null;
  /** The result's next review: a preview at Check, then what the save returned. */
  nextSchedule: MemorySchedule | null;
  /** When the shown result was graded; its dates count from here. */
  outcomeNow: number;
  /** The checked try's time when it is saved as the review; a retry resends it. */
  reviewSaveNow: number | null;
  packMemberResults: PackMemberResult[];
  /**
   * The schedule a held cold miss would save. The after-miss refresher's
   * result bar starts from it.
   */
  heldMissPreview: MemorySchedule | null;
  /** A counted review landed on this card, so a later cold miss isn't held. */
  countedToday: boolean;
  staleCue: StaleCue;
  /**
   * Which submit owns the spinner. The result button mounts as soon as the
   * answer is checked, while the save is still running, and shows "Saving…"
   * until it settles so it doesn't offer Try again or Continue early.
   */
  submitKind: "grade" | "read" | null;
}

export type PracticeCardAction =
  /** The learner typed; the first keystroke settles the stale cue. */
  | { type: "typed"; answer: string; staleNow: boolean }
  /** The preview-only fill button set the answer. */
  | { type: "filled"; answer: string }
  | { type: "submitting"; kind: "grade" | "read" }
  | {
      type: "checked";
      checked: CheckedTry;
      now: number;
      preview: MemorySchedule | null;
      /** Null leaves the current rows. */
      packMemberResults: PackMemberResult[] | null;
      reviewSaveNow: number | null;
    }
  /** A cold miss is held on the server, not yet counted. */
  | { type: "held"; preview: MemorySchedule | null }
  | { type: "saveFailed" }
  /** The save settled; `counted` when it was today's counted review. */
  | { type: "saved"; schedule?: MemorySchedule | null; counted?: boolean }
  /** A held miss was applied when leaving the card. */
  | { type: "heldApplied" }
  | { type: "readStarted"; now: number }
  /** Back to an empty answer box (Continue, Try again, a refresher step). */
  | { type: "reset" };

export function initialPracticeCardState(now: number): PracticeCardState {
  return {
    answer: "",
    checked: null,
    saveError: null,
    nextSchedule: null,
    outcomeNow: now,
    reviewSaveNow: null,
    packMemberResults: [],
    heldMissPreview: null,
    countedToday: false,
    staleCue: "pending",
    submitKind: null,
  };
}

export function practiceCardReducer(
  state: PracticeCardState,
  action: PracticeCardAction,
): PracticeCardState {
  switch (action.type) {
    case "typed":
      return {
        ...state,
        answer: action.answer,
        staleCue:
          state.staleCue === "pending"
            ? action.staleNow
              ? "shown"
              : "off"
            : state.staleCue,
      };
    case "filled":
      return { ...state, answer: action.answer };
    case "submitting":
      return { ...state, submitKind: action.kind };
    case "checked":
      return {
        ...state,
        checked: action.checked,
        outcomeNow: action.now,
        nextSchedule: action.preview,
        reviewSaveNow: action.reviewSaveNow,
        packMemberResults: action.packMemberResults ?? state.packMemberResults,
      };
    case "held":
      return {
        ...state,
        saveError: null,
        heldMissPreview: action.preview,
      };
    case "saveFailed":
      return { ...state, saveError: REFRESH_SAVE_ERROR };
    case "saved":
      return {
        ...state,
        saveError: null,
        nextSchedule: action.schedule ?? state.nextSchedule,
        countedToday: state.countedToday || action.counted === true,
      };
    case "heldApplied":
      return { ...state, countedToday: true };
    case "readStarted":
      return { ...state, outcomeNow: action.now, nextSchedule: null };
    case "reset":
      return {
        ...state,
        answer: "",
        checked: null,
        saveError: null,
        nextSchedule: null,
        reviewSaveNow: null,
        packMemberResults: [],
        staleCue: "off",
      };
  }
}

export function journeyFillFrom(schedule: {
  learnStage: number;
  stageReps?: number;
  status?: MemoryStatus;
  intervalDays?: number;
  ease?: number;
}): JourneyBarFill {
  return {
    learnStage: schedule.learnStage,
    stageReps: schedule.stageReps,
    status: schedule.status,
    intervalDays: schedule.intervalDays,
    ease: schedule.ease,
  };
}

/**
 * A pack member's own word count, from the composite segment for that member
 * (segments follow the member order). Its bar then reads the same learned
 * percent as that verse's learn page.
 */
export function segmentWordCount(
  segments: readonly CompositePassageSegment[] | undefined,
  index: number,
): number | undefined {
  const segment = segments?.[index];
  return segment ? countVerseWords(segment.text) : undefined;
}

/** Review together: each member's own next schedule after this grade. */
export function previewPackMembers(args: {
  refs: readonly CardReference[];
  schedules: readonly MemoryScheduleSnapshot[];
  segments: readonly CompositePassageSegment[] | undefined;
  quality: VerseAttemptQuality;
  accuracy: number;
  now: number;
  wordCount: number;
  timeZone: string | undefined;
}): PackMemberResult[] {
  return args.refs.flatMap((reference, index) => {
    const snapshot = args.schedules[index];
    if (!snapshot) return [];
    const next = previewNextSchedule(snapshot, {
      quality: args.quality,
      accuracy: args.accuracy,
      mode: "review",
      now: args.now,
      wordCount: args.wordCount,
      tzOffsetMinutes: new Date(args.now).getTimezoneOffset(),
      timeZone: args.timeZone,
      item: "verse",
    });
    if (!next) return [];
    return [
      {
        reference,
        from: journeyFillFrom(snapshot),
        next,
        wordCount: segmentWordCount(args.segments, index),
      },
    ];
  });
}

export interface PracticeCardViewInput {
  state: PracticeCardState;
  refresher: {
    kind: VerseRefresherKind | null;
    phase: VerseRefresherPhase;
    isOpen: boolean;
    firstLetters: boolean;
  };
  status: MemoryStatus;
  learnStage: number;
  stageReps: number;
  wordCount: number;
  hintStage: HintStage;
  locked: boolean;
  /** This verse's review is spent for the session. */
  reviewed: boolean;
  nextStep: string;
  composite: boolean;
  /**
   * A verse, or a due Memorized passage with its hint ready: the cards that
   * hold a cold miss and offer the refresher.
   */
  refresherCard: boolean;
  showScheduleOutcome: boolean;
  practiceOnly: boolean;
  practiceReview: boolean;
  advancesOnContinue: boolean;
  offerRefresher: boolean;
  /** The verse text loaded, with no error. */
  textReady: boolean;
  /** The verse or passage is stale, by its own rule. */
  stale: boolean;
  checkedQuality: VerseAttemptQuality | null;
  checkedAccuracy: number;
  submitPending: boolean;
}

/**
 * Practice more: a practice-only Learning card. Nothing counts, so it shows no
 * today count or journey bar, and its hints follow its own rep count.
 */
export function isPracticeMore(
  practiceOnly: boolean,
  status: MemoryStatus,
): boolean {
  return practiceOnly && !isReviewPhase(status);
}

/** Everything the card shows that follows from its state and props. */
export function practiceCardView(input: PracticeCardViewInput) {
  const { state, refresher, status, learnStage, stageReps, wordCount } = input;
  const checked = state.checked !== null;
  const reviewPhase = isReviewPhase(status);
  const practiceMore = isPracticeMore(input.practiceOnly, status);
  const practiceRound = refresher.kind === "practice";
  const practiceFromMemory = practiceRound && refresher.phase === "step2";
  const afterMissStep2 =
    refresher.kind === "after-miss" && refresher.phase === "step2";
  const countedFromMemory =
    input.showScheduleOutcome &&
    reviewPhase &&
    input.refresherCard &&
    !refresher.firstLetters &&
    !practiceRound;
  // A try saved as the verse's review: a failed save shows the save error, and
  // its retry resends the first try's time.
  const savesReview =
    countedFromMemory || (input.practiceReview && !refresher.firstLetters);

  // "Refresh it first" on a stale Memorized verse or passage, decided before
  // the first keystroke and gone for good once a try or refresher starts.
  const showRefresherLink =
    input.offerRefresher &&
    input.refresherCard &&
    reviewPhase &&
    input.textReady &&
    refresher.phase === "off";
  const staleNow = showRefresherLink && input.stale;
  const showStaleCue =
    state.staleCue === "shown" || (state.staleCue === "pending" && staleNow);

  const requiredToday = requiredRepsFor(learnStage, wordCount);
  const stageInfo = PRACTICE_STAGES[learnStage] ?? PRACTICE_STAGES[0];
  const liveGoalLabel =
    reviewPhase || practiceMore
      ? null
      : `${stageInfo.label} · ${currentStageStep(stageReps, requiredToday)} of ${requiredToday} today`;
  const sessionGoalLabel = state.checked?.goalLabel ?? liveGoalLabel;

  // A session-ending clear locks the verse the instant its attempt is adopted.
  // Hold the graded result until the learner continues so the feedback they
  // just earned isn't swapped out from under them.
  const showReviewed = input.reviewed && !checked && !refresher.isOpen;
  const showLocked =
    input.locked && !checked && !showReviewed && !refresher.isOpen;
  const showDone = showLocked || showReviewed;

  const isReadPrime = input.hintStage === "full";
  const promptLine = showReviewed
    ? "Done for today"
    : showLocked
      ? input.nextStep
      : isReadPrime
        ? "Read it through, then continue"
        : isFromMemoryLearning(learnStage, status)
          ? fromMemoryPromptLine(stageReps)
          : input.hintStage === "hidden"
            ? input.composite
              ? "Recite the whole passage from memory"
              : "Type the verse from memory"
            : "Type what you remember";

  const canContinueRead =
    !input.locked && !(input.reviewed && !refresher.isOpen) && input.textReady;
  const canCheckAnswer = canContinueRead && state.answer.trim().length > 0;

  const accuracy = input.checkedAccuracy;
  const madeLearningProgress =
    input.checkedQuality !== null &&
    isLearningProgressAttempt(
      input.checkedQuality,
      accuracy,
      learnStage,
      stageReps,
      wordCount,
    );
  // Once graduated, another strong recall is just another practice pass — offer
  // "Try again" instead of implying the learning journey still advances. Review
  // spends every graded due try (`advancesOnContinue`), so this path is Learn
  // steps, passage frontier, not-due Practice, and Practice more.
  const offerPracticeAgain =
    !input.advancesOnContinue &&
    (reviewPhase || practiceMore || !madeLearningProgress);

  const showHeldOffer =
    checked &&
    !refresher.isOpen &&
    reviewPhase &&
    input.refresherCard &&
    input.showScheduleOutcome &&
    accuracy < LEARN_PROGRESS_ACCURACY;
  const afterMissCountedResult = afterMissStep2 && checked && !practiceRound;
  const showJourneyBar =
    !practiceMore && (!refresher.isOpen || afterMissCountedResult);
  const heldResult = showHeldOffer || afterMissCountedResult;
  const barSchedule = checked && heldResult ? state.nextSchedule : null;
  const dateOnlyClosing =
    heldResult && state.nextSchedule
      ? nextReviewResultLine(state.nextSchedule, state.outcomeNow)
      : null;

  const everyWordRetry =
    refresher.phase === "every-word" && accuracy < LEARN_PROGRESS_ACCURACY;
  const showTryAgain =
    Boolean(state.saveError) ||
    everyWordRetry ||
    (offerPracticeAgain &&
      !countedFromMemory &&
      !practiceRound &&
      !showHeldOffer &&
      !refresher.firstLetters);
  const showTryAnother =
    checked &&
    !state.saveError &&
    refresher.phase === "step2" &&
    accuracy < (practiceRound ? 100 : LEARN_PROGRESS_ACCURACY);
  const gradePending = input.submitPending && state.submitKind === "grade";
  const resultAction: "saving" | "try-again" | "continue" =
    gradePending && !state.saveError
      ? "saving"
      : showTryAgain
        ? "try-again"
        : "continue";

  return {
    practiceMore,
    practiceRound,
    practiceFromMemory,
    afterMissStep2,
    countedFromMemory,
    savesReview,
    showRefresherLink,
    staleNow,
    showStaleCue,
    liveGoalLabel,
    sessionGoalLabel,
    showReviewed,
    showLocked,
    showDone,
    isReadPrime,
    promptLine,
    canCheckAnswer,
    canContinueRead,
    showHeldOffer,
    afterMissCountedResult,
    showJourneyBar,
    barSchedule,
    dateOnlyClosing,
    everyWordRetry,
    showTryAgain,
    showTryAnother,
    gradePending,
    resultAction,
  };
}

export type PracticeCardView = ReturnType<typeof practiceCardView>;
