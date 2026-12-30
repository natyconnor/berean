import type { Dispatch, MutableRefObject } from "react";

import {
  classifyVerseAttempt,
  verseAttemptAccuracy,
} from "@/components/memory/attempt/verse-attempt-quality";
import type { RecordVerseAttemptResult } from "@/components/memory/attempt/use-record-verse-attempt";
import { type DiffToken, diffWords } from "@/lib/diff-words";
import { isHoldableColdMiss } from "@/lib/held-verse-attempt";
import {
  LEARN_PROGRESS_ACCURACY,
  isReviewPhase,
  type MemoryStatus,
} from "@/lib/memory-scheduler";
import {
  previewNextSchedule,
  type MemoryScheduleSnapshot,
} from "@/lib/memory-schedule-preview";
import { missedVerses } from "@/lib/passage-shaky";
import { checkedNow } from "@/lib/server-clock";
import { getViewerTimeZone } from "@/lib/viewer-timezone";

import { verseScores } from "../passage/passage-session-model";
import { passageVersesIn } from "../passage/use-passage-review";
import type { JourneyBarFill } from "./learning-journey-bar";
import type {
  PracticeCardAction,
  PracticeCardState,
  PracticeCardView,
} from "./practice-card-model";
import { useHeldMiss, type HeldAttemptId } from "./use-held-miss";
import type { PassageHint } from "./use-practice-card-verse";
import type { HoldResult, RecordOptions } from "./use-practice-saves";
import type { useVerseRefresher } from "./use-verse-refresher";

/** What a practice card grades by, and where its tries and exits go. */
export interface PracticeCardSession {
  /** Lifecycle status — reviewing grows the bar toward mastered. */
  status: MemoryStatus;
  /** Live SM-2 snapshot used to preview the next review interval on Check. */
  scheduleSnapshot: MemoryScheduleSnapshot;
  /**
   * A card in Review: a due try from memory reschedules the verse, and a miss
   * is held while a refresher is on offer.
   */
  isReview: boolean;
  reviewItem: "verse" | "passage";
  /**
   * A Practice card: tries record nothing, and the quiet link opens the
   * practice-only refresher instead of the counted one.
   */
  practiceOnly: boolean;
  /**
   * Set, the passage card runs the refresher and held miss a verse card does.
   */
  passageHint?: PassageHint;
  /**
   * ••• Refresh: the card opens in the refresher, and Continue on its From
   * memory result calls this instead of returning to the cold try.
   */
  onRefreshDone?: () => void;
  /** Back / Home flush a held miss even if the card has not unmounted yet. */
  leaveHeldRef: MutableRefObject<(() => Promise<void>) | undefined>;
  onRecord: (
    tokens: DiffToken[],
    wordCount: number,
    opts?: RecordOptions,
  ) => Promise<RecordVerseAttemptResult>;
  onHold: (
    tokens: DiffToken[],
    wordCount: number,
    answer: string,
    now: number,
  ) => Promise<HoldResult>;
  onApplyHeld: (
    heldId: HeldAttemptId,
    accuracy: number,
    wordCount: number,
  ) => Promise<RecordVerseAttemptResult>;
  /** Fired when the learner dismisses a checked attempt's result. */
  onContinueAfterResult: () => void;
  /** Continue on a held miss: the verse is spent, but this render still thinks it is due. */
  onContinueAfterHeld: () => void;
  onJourneyPreview: (
    preview: { from: JourneyBarFill; to: JourneyBarFill } | null,
  ) => void;
}

/**
 * What the learner can do on a practice card: check the answer, continue,
 * retry a failed save, and open a refresher. Each saves what it should and
 * moves the card on. What the card shows is in `practiceCardView`.
 */
export function usePracticeCardActions({
  session,
  state,
  dispatch,
  view,
  refresher,
  refresherCard,
  versePlainText,
  wordCount,
  checkedAccuracy,
  savedFill,
  submit,
  focusAnswer,
  revealStep,
}: {
  session: PracticeCardSession;
  state: PracticeCardState;
  dispatch: Dispatch<PracticeCardAction>;
  view: PracticeCardView;
  refresher: ReturnType<typeof useVerseRefresher>;
  refresherCard: boolean;
  versePlainText: string;
  wordCount: number;
  checkedAccuracy: number;
  /** The journey bar before this try. */
  savedFill: JourneyBarFill;
  submit: (task: () => Promise<void>) => void;
  focusAnswer: () => void;
  revealStep: () => void;
}) {
  const {
    scheduleSnapshot,
    isReview,
    practiceOnly,
    passageHint,
    onRefreshDone,
    onRecord,
    onHold,
    onJourneyPreview,
  } = session;
  const { practiceRound, afterMissStep2, countedFromMemory, showHeldOffer } =
    view;
  const held = useHeldMiss({
    apply: (miss) => session.onApplyHeld(miss.id, miss.accuracy, wordCount),
    onApplied: () => dispatch({ type: "heldApplied" }),
    leaveRef: session.leaveHeldRef,
  });

  function recordOptions(now: number): RecordOptions {
    const hold = refresher.firstLetters;
    const heldMiss = afterMissStep2 ? held.peek() : null;
    return {
      now,
      hint: hold ? "first-letters" : undefined,
      holdSchedule: hold || undefined,
      refresherUsed: refresher.phase === "step2" || undefined,
      replaceHeldId: heldMiss?.id,
      skipSessionRow: practiceRound,
      heldMissAccuracy: heldMiss?.accuracy,
    };
  }

  /**
   * A try's save settled; a failed one shows the save error. Practice that
   * saves nothing always comes back `ok`, so it never shows one.
   */
  function settleRecord(result: RecordVerseAttemptResult) {
    if (!result.ok) return dispatch({ type: "saveFailed" });
    // The after-miss refresher's try replaced the held miss as the review.
    if (afterMissStep2) held.clear();
    dispatch({
      type: "saved",
      schedule: result.schedule,
      counted: afterMissStep2 || countedFromMemory,
    });
  }

  function resetTyping(options?: {
    keepJourneyPreview?: boolean;
    revealHeader?: boolean;
  }) {
    dispatch({ type: "reset" });
    if (!options?.keepJourneyPreview) onJourneyPreview(null);
    if (options?.revealHeader) revealStep();
    else focusAnswer();
  }

  function checkAnswer() {
    if (!view.canCheckAnswer || state.checked) return;
    // The lock keeps a double-tap from recording twice before the result view
    // (driven by `checked`) mounts and replaces this button. The action stays
    // disabled, labeled Saving..., until the record settles. Grading is local
    // and already on screen; the wait is the Convex write.
    dispatch({ type: "submitting", kind: "grade" });
    submit(async () => {
      const now = Date.now();
      const tokens = diffWords(state.answer, versePlainText);
      const quality = classifyVerseAttempt(tokens);
      const accuracy = verseAttemptAccuracy(tokens);
      if (refresher.phase === "step1") {
        // Under 85% on a verse (each verse of a passage on its own) adds an
        // every-word First letters step on just those verses.
        const weak = passageHint
          ? missedVerses(
              verseScores(tokens, passageVersesIn(passageHint.segments)),
            )
          : null;
        if (weak ? weak.length > 0 : accuracy < LEARN_PROGRESS_ACCURACY) {
          refresher.needEveryWord(weak ?? []);
        }
      }
      const holdingColdMiss = isHoldableColdMiss({
        reviewPhase: isReviewPhase(session.status) && refresherCard,
        due: isReview && scheduleSnapshot.dueAt <= checkedNow(now),
        accuracy,
        passAccuracy: LEARN_PROGRESS_ACCURACY,
        refresherOpen: refresher.isOpen,
        countedToday: state.countedToday,
      });
      const waitForSave =
        holdingColdMiss || countedFromMemory || refresher.firstLetters;
      const heldMissAccuracy = afterMissStep2
        ? held.peek()?.accuracy
        : undefined;
      const preview =
        isReview &&
        quality &&
        (holdingColdMiss || afterMissStep2 || !waitForSave)
          ? previewNextSchedule(scheduleSnapshot, {
              quality,
              accuracy,
              mode: "review",
              now: checkedNow(now),
              wordCount,
              tzOffsetMinutes: new Date(checkedNow(now)).getTimezoneOffset(),
              timeZone: getViewerTimeZone(),
              item: session.reviewItem,
              refresherUsed: afterMissStep2,
              heldMissAccuracy,
            })
          : null;
      dispatch({
        type: "checked",
        checked: {
          practiceOnly,
          counted: countedFromMemory,
          coldMiss: holdingColdMiss,
          goalLabel: view.liveGoalLabel,
        },
        now: checkedNow(now),
        preview,
        saveNow: now,
      });
      if (preview && !practiceRound) {
        onJourneyPreview({
          from:
            afterMissStep2 && state.heldMissPreview
              ? state.heldMissPreview
              : savedFill,
          to: preview,
        });
      }
      if (holdingColdMiss) {
        const result = await onHold(tokens, wordCount, state.answer, now);
        if (!result.ok) {
          dispatch({ type: "saveFailed" });
          return;
        }
        held.hold({ id: result.heldId, accuracy });
        dispatch({ type: "held", preview });
        return;
      }
      const result = await onRecord(tokens, wordCount, recordOptions(now));
      if (refresher.firstLetters) {
        // A hinted round changes no progress, so losing its log stays quiet.
        dispatch({ type: "saved" });
        return;
      }
      settleRecord(result);
    });
  }

  /** Continue on a failed save: send the checked try again. */
  function retryCountedSave() {
    dispatch({ type: "submitting", kind: "grade" });
    submit(async () => {
      const now = state.saveNow ?? Date.now();
      const tokens = diffWords(state.answer, versePlainText);
      if (showHeldOffer) {
        if (held.peek()) {
          await applyHeldAndContinue();
          return;
        }
        const result = await onHold(tokens, wordCount, state.answer, now);
        if (!result.ok) return;
        held.hold({ id: result.heldId, accuracy: checkedAccuracy });
        dispatch({ type: "held", preview: state.nextSchedule });
        return;
      }
      settleRecord(await onRecord(tokens, wordCount, recordOptions(now)));
    });
  }

  /** Continue on a held miss without a refresher: count it and move on. */
  async function applyHeldAndContinue() {
    const result = await held.applyHeld();
    if (!result.ok) {
      dispatch({ type: "saveFailed" });
      return;
    }
    refresher.close();
    resetTyping();
    session.onContinueAfterHeld();
  }

  function continueRead() {
    if (!view.canContinueRead) return;
    dispatch({ type: "submitting", kind: "read" });
    submit(async () => {
      // Still set after a failed save, so trying again can't count twice.
      const now = state.saveNow ?? Date.now();
      dispatch({ type: "readStarted", now: checkedNow(), saveNow: now });
      const tokens = diffWords(versePlainText, versePlainText);
      settleRecord(await onRecord(tokens, wordCount, { now }));
    });
  }

  /** The result's main button. */
  function continueAttempt() {
    if (state.saveError) {
      retryCountedSave();
      return;
    }
    if (refresher.firstLetters) {
      const keepJourneyPreview = held.peek() !== null;
      if (view.everyWordRetry) {
        resetTyping({ keepJourneyPreview });
        return;
      }
      refresher.continueToNext();
      resetTyping({ keepJourneyPreview, revealHeader: true });
      return;
    }
    if (onRefreshDone && refresher.phase === "step2") {
      onRefreshDone();
      return;
    }
    if (!refresher.isOpen && held.peek()) {
      dispatch({ type: "submitting", kind: "grade" });
      submit(applyHeldAndContinue);
      return;
    }
    refresher.close();
    resetTyping();
    session.onContinueAfterResult();
  }

  function openRefresher(kind: "pre-try" | "after-miss" | "practice") {
    if (kind === "after-miss" && !held.peek()) return;
    dispatch({ type: "reset" });
    if (kind === "practice") onJourneyPreview(null);
    refresher.open(kind);
    revealStep();
  }

  return {
    hasHeldTry: held.hasHeldTry,
    checkAnswer,
    continueRead,
    continueAttempt,
    openRefresher,
  };
}
