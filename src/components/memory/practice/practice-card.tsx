import { type JSX, useEffect, useMemo, useReducer } from "react";
import { motion, useReducedMotion } from "framer-motion";

import { requiresExactToAdvance } from "@/components/memory/attempt/from-memory-messages";
import { SaveErrorLine } from "@/components/memory/attempt/save-error-line";
import {
  classifyVerseAttempt,
  verseAttemptAccuracy,
} from "@/components/memory/attempt/verse-attempt-quality";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { diffWords } from "@/lib/diff-words";
import {
  COUNTED_TODAY_CLOSING,
  PRACTICE_ONLY_CLOSING,
  SESSION_COMPLETE_FOOTER,
  refresherHeader,
  stepShortLabel,
} from "@/lib/memory-copy";
import type { MemorySessionLabel } from "@/lib/memory-session";
import {
  READER_MEASURE_CLASS,
  SESSION_VERSE_TEXT_CLASS,
} from "@/lib/reader-typography";
import { checkedNow } from "@/lib/server-clock";
import { cn } from "@/lib/utils";
import { formatVerseRefTitle } from "@/lib/verse-ref-utils";

import type { Id } from "../../../../convex/_generated/dataModel";
import type { VerseRef } from "../../../../shared/verse-ref";
import type { JourneyBarFill } from "./learning-journey-bar";
import { PracticeCardFooter } from "./practice-card-footer";
import {
  initialPracticeCardState,
  isPracticeMore,
  practiceCardReducer,
  practiceCardView,
} from "./practice-card-model";
import {
  PracticeCardDone,
  PracticeCardHeader,
  PracticeCardHint,
  PracticeCardResult,
} from "./practice-card-sections";
import { practiceChromeFor } from "./practice-stages";
import {
  usePracticeCardActions,
  type PracticeCardSession,
} from "./use-practice-card-actions";
import {
  useFocusNextControl,
  usePracticeCardFocus,
} from "./use-practice-card-focus";
import {
  usePracticeCardVerse,
  type CompositeCardPassage,
} from "./use-practice-card-verse";
import { useVerseRefresher } from "./use-verse-refresher";

interface PracticeCardProps extends PracticeCardSession {
  sessionLabel: MemorySessionLabel;
  reference: VerseRef;
  /** Reads this verse's recent tries for the stale "Refresh it first" cue. */
  verseRefId?: Id<"verseRefs">;
  /** Set when this card is a whole pack recited as one passage. */
  composite: CompositeCardPassage | null;
  /** Server-authoritative band for this verse (0..3). */
  learnStage: number;
  /** Server-authoritative exact reps banked on the current band. */
  stageReps: number;
  /** Soft-locked: today's learning session is done. */
  locked: boolean;
  /** What comes next for this verse, shown while it is soft-locked. */
  nextStep: string;
  /**
   * Set once this verse's review is spent for the session: the card is
   * read-only, with this outcome line ("Next review Thu").
   */
  reviewedOutcome?: string;
  /**
   * Moves on from the card while it is read-only (soft-locked or reviewed):
   * to the next card with work left, or to the end of the run.
   */
  onLeaveDone: () => void;
  /** "Next" while another card has work left, else "Continue". */
  leaveDoneLabel: string;
  position: number;
  total: number;
  /** Quiet refresher link. Gate on Memorized + loaded lives in the card. */
  offerRefresher: boolean;
  /** A passage card's passage is stale, by its Review page's rule. */
  passageStale: boolean;
  /**
   * This verse is spent for the session, so dismissing the result leaves the
   * card instead of setting up another rep.
   */
  advancesOnContinue: boolean;
  /** Practice more: a result's Done leaves for where the run started. */
  onDone?: () => void;
  onSavingChange: (saving: boolean) => void;
}

/**
 * One verse or passage to read, type or recite. The rules for what it shows
 * are in `practiceCardView`, what its buttons do in `usePracticeCardActions`,
 * and its text and hints in `usePracticeCardVerse`.
 */
export function PracticeCard(props: PracticeCardProps): JSX.Element {
  const {
    sessionLabel,
    composite,
    learnStage,
    stageReps,
    status,
    scheduleSnapshot,
    locked,
    reviewedOutcome,
    isReview,
    offerRefresher,
    practiceOnly,
    onRefreshDone,
    passageHint,
    onSavingChange,
  } = props;
  const reduceMotion = useReducedMotion();
  const refresher = useVerseRefresher(
    onRefreshDone ? (practiceOnly ? "practice" : "pre-try") : undefined,
  );
  const [state, dispatch] = useReducer(practiceCardReducer, undefined, () =>
    initialPracticeCardState(checkedNow()),
  );
  const { saveError } = state;
  const checked = state.checked !== null;
  const {
    answerInputRef,
    mainActionRef,
    refresherOfferRef,
    revealPendingRef,
    headerId,
    bannerId,
    errorId,
    step2PromptId,
    focusAnswer,
    revealStep,
  } = usePracticeCardFocus();
  // Serializes attempt submission for this card: the synchronous in-flight lock
  // collapses same-tick double activations (double-tap, touch+mouse, Enter +
  // click) into a single recorded attempt, and `submitPending` shows a spinner
  // on the disabled control while it's in flight. One lock covers Read and
  // check so those actions can't overlap. `submitKind` is set in the same
  // turn as the lock, so it batches with `submitPending`.
  const { submit, pending: submitPending } = useSubmitLock();
  const refresherCard = !composite || passageHint !== undefined;

  useEffect(() => {
    onSavingChange(submitPending);
    return () => onSavingChange(false);
  }, [onSavingChange, submitPending]);

  const {
    verses,
    versePlainText,
    wordCount,
    hintStage,
    tokens,
    stale,
    loading,
    error,
    retryLoad,
  } = usePracticeCardVerse({
    reference: props.reference,
    verseRefId: props.verseRefId,
    composite,
    passageHint,
    passageStale: props.passageStale,
    status,
    learnStage,
    stageReps,
    practiceMore: isPracticeMore(practiceOnly, status),
    checkStale: offerRefresher && !onRefreshDone,
    refresher,
  });
  const textUnavailable = loading || Boolean(error);

  const checkedDiffTokens = useMemo(
    () => (checked ? diffWords(state.answer, versePlainText) : []),
    [checked, state.answer, versePlainText],
  );
  const checkedAccuracy = verseAttemptAccuracy(checkedDiffTokens);
  const checkedQuality = classifyVerseAttempt(checkedDiffTokens);
  const view = practiceCardView({
    state,
    refresher,
    status,
    learnStage,
    stageReps,
    wordCount,
    hintStage,
    locked,
    reviewed: reviewedOutcome !== undefined,
    nextStep: props.nextStep,
    composite: composite !== null,
    refresherCard,
    isReview,
    practiceOnly,
    advancesOnContinue: props.advancesOnContinue,
    offerRefresher,
    textReady: !textUnavailable && versePlainText !== "",
    stale,
    checkedQuality,
    checkedAccuracy,
    submitPending,
  });
  const savedFill: JourneyBarFill = {
    learnStage,
    stageReps,
    status,
    intervalDays: scheduleSnapshot.intervalDays,
    ease: scheduleSnapshot.ease,
  };
  const barFill = view.barSchedule ?? savedFill;

  const actions = usePracticeCardActions({
    session: props,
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
  });
  const resultPress = useFocusNextControl({
    answerInputRef,
    mainActionRef,
    refresherOfferRef,
    revealPendingRef,
    bannerId,
    checked,
    isReadPrime: view.isReadPrime,
    showDone: view.showDone,
    offeringRefresher: view.showHeldOffer,
    hasHeldTry: actions.hasHeldTry,
    submitPending,
    saveError,
  });

  const stageColor = practiceChromeFor(learnStage, status);
  const onFromMemoryStep = refresher.phase === "step2";

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.2 }}
    >
      <Card className={cn("mx-auto w-full overflow-hidden", stageColor.panel)}>
        <PracticeCardHeader
          headerId={headerId}
          stepLabel={
            refresher.step
              ? refresherHeader(refresher.step, refresher.total)
              : `${sessionLabel} · ${stepShortLabel(learnStage)}`
          }
          title={
            composite ? composite.title : formatVerseRefTitle(props.reference)
          }
          position={
            composite
              ? `${composite.verseCount} verse${composite.verseCount === 1 ? "" : "s"} · one recitation`
              : `Verse ${props.position + 1} of ${props.total}`
          }
          stageColor={stageColor}
          view={view}
          locked={locked}
          learnStage={learnStage}
          journeyBar={{
            ...barFill,
            wordCount,
            from:
              view.afterMissCountedResult && state.heldMissPreview
                ? state.heldMissPreview
                : view.showHeldOffer
                  ? savedFill
                  : undefined,
          }}
        />

        <CardContent className="space-y-5">
          {view.showDone ? (
            <PracticeCardDone
              title={view.showReviewed ? "Reviewed" : "Done for today"}
              line={
                view.showReviewed
                  ? reviewedOutcome
                  : `You've done today's step for this verse. ${SESSION_COMPLETE_FOOTER}`
              }
              stageColor={stageColor}
            />
          ) : state.checked ? (
            <PracticeCardResult
              result={{
                typedAnswer: state.answer,
                versePlainText,
                diffTokens: checkedDiffTokens,
                showScheduleOutcome: isReview,
                requireExactToAdvance: requiresExactToAdvance(
                  learnStage,
                  status,
                  stageReps,
                  wordCount,
                ),
                nextSchedule: state.nextSchedule,
                now: state.outcomeNow,
                scheduleHeld: refresher.firstLetters || view.practiceRound,
                unscheduled: state.checked.practiceOnly,
                skipCelebrate: refresher.firstLetters,
                saveError,
                bannerId,
                errorId,
                closingLine:
                  view.practiceFromMemory || view.practiceMore
                    ? PRACTICE_ONLY_CLOSING
                    : view.dateOnlyClosing,
                countedLine:
                  onRefreshDone &&
                  state.checked.counted &&
                  onFromMemoryStep &&
                  !submitPending &&
                  !saveError
                    ? COUNTED_TODAY_CLOSING
                    : null,
                practiceOnly: view.practiceFromMemory,
              }}
              showFullText={checkedQuality !== "exact"}
              segments={composite?.segments}
              verses={verses}
            />
          ) : (
            <>
              <PracticeCardHint
                isPassage={composite !== null}
                stageColor={stageColor}
                loading={loading}
                error={error}
                onRetryLoad={retryLoad}
                hidden={hintStage === "hidden"}
                tokens={tokens}
                step2PromptId={onFromMemoryStep ? step2PromptId : undefined}
                onRefresher={
                  view.showRefresherLink
                    ? () =>
                        actions.openRefresher(
                          practiceOnly ? "practice" : "pre-try",
                        )
                    : undefined
                }
                refreshFirst={view.showStaleCue}
                disabled={submitPending}
              />
              <SaveErrorLine
                id={errorId}
                error={saveError}
                className="text-center"
              />
              {!view.isReadPrime && (
                <Textarea
                  ref={answerInputRef}
                  value={state.answer}
                  onChange={(event) =>
                    dispatch({
                      type: "typed",
                      answer: event.target.value,
                      staleNow: view.staleNow,
                    })
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.shiftKey) return;
                    event.preventDefault();
                    actions.checkAnswer();
                  }}
                  placeholder={
                    composite
                      ? "Type the passage from memory"
                      : "Type what you remember"
                  }
                  className={cn(
                    "mx-auto bg-background/80 px-4 py-3",
                    SESSION_VERSE_TEXT_CLASS,
                    READER_MEASURE_CLASS,
                    composite
                      ? "min-h-[300px] max-h-[60vh] resize-y"
                      : "min-h-[170px] resize-none",
                  )}
                  aria-label={composite ? "Your recited passage" : "Your verse"}
                  aria-describedby={
                    onFromMemoryStep ? `${headerId} ${step2PromptId}` : headerId
                  }
                />
              )}
            </>
          )}
        </CardContent>

        <PracticeCardFooter
          view={view}
          isPassage={composite !== null}
          checked={checked}
          submitPending={submitPending}
          hasHeldTry={actions.hasHeldTry}
          versePlainText={versePlainText}
          textUnavailable={textUnavailable}
          mainActionRef={mainActionRef}
          refresherOfferRef={refresherOfferRef}
          bannerId={bannerId}
          errorId={saveError ? errorId : undefined}
          onFillAnswer={(answer) => dispatch({ type: "filled", answer })}
          onCheck={actions.checkAnswer}
          onContinueRead={actions.continueRead}
          onContinueResult={actions.continueAttempt}
          allowResultClick={resultPress.allowClick}
          onOpenRefresher={actions.openRefresher}
          onDone={props.onDone}
          onLeaveDone={props.onLeaveDone}
          leaveDoneLabel={props.leaveDoneLabel}
        />
      </Card>
    </motion.div>
  );
}
