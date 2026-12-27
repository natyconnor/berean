import { useEffect, useReducer, useRef, type Dispatch, type JSX } from "react";
import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";

import {
  INITIAL_LEARN_SESSION,
  isRefreshable,
  learnPhaseLabel,
  learnResult,
  learnScreen,
  learnSessionReducer,
  settledPhase,
  warmupStarts,
  type LearnResult,
} from "@/components/memory/passage/learn-session-model";
import type {
  PassageRecallResult,
  PassageRecallResultView,
} from "@/components/memory/passage/passage-recall-card";
import {
  learnRecall,
  learnRefresherRecall,
  withJourneyProgress,
  type PassageRecall,
} from "@/components/memory/passage/passage-recalls";
import {
  gradeFirstLetters,
  needARefresher,
  PRACTICE_ONLY_RESULT,
} from "@/components/memory/passage/passage-refresher";
import {
  BUDGET_EXHAUSTED_COPY,
  connectPairTitle,
  FRONTIER_LOCKED_COPY,
  latestLockedPiece,
  nextUnreachedPiece,
  pieceCardTitle,
  ropeWindowPieceIndexes,
  SAVE_ATTEMPT_ERROR,
  START_VERSE_ERROR,
  tzOffsetMinutesAt,
  verseScores,
} from "@/components/memory/passage/passage-session-model";
import {
  CarriedOverNotice,
  ConnectPanel,
  DoneTodayPanel,
  NextVersePanel,
  SectionCompletePanel,
  WarmupControls,
} from "@/components/memory/passage/passage-session-panels";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { SessionRecall } from "@/components/memory/passage/session-recall";
import { useCarriedOverNotice } from "@/components/memory/passage/use-carried-over-notice";
import type {
  PassageProgress,
  PassageProgressAction,
} from "@/components/memory/passage/use-passage-progress";
import { passageVersesIn } from "@/components/memory/passage/use-passage-review";
import type { PassageText } from "@/components/memory/passage/use-passage-text";
import { useVerseRefresher } from "@/components/memory/practice/use-verse-refresher";
import { getSessionNow, syncSessionNow } from "@/hooks/use-live-now";
import {
  PASSAGE_PASS_ACCURACY,
  ropePieceIndexes,
} from "@/lib/passage-frontier";
import { stepShortLabel } from "@/lib/memory-copy";
import type { PassagePiece } from "@/lib/passage-pieces";
import {
  reducePassageSession,
  type PassageSessionState,
} from "@/lib/passage-session";
import { saveStamp } from "@/lib/server-clock";
import { getViewerTimeZone } from "@/lib/viewer-timezone";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

interface LearnSessionProps {
  packId: Id<"packs">;
  packName: string;
  view: PassageView;
  now: number;
  text: PassageText;
  progress: PassageProgress;
  dispatchProgress: Dispatch<PassageProgressAction>;
  /** A saved try, whose result is `held` on screen or not. */
  onLearned: (
    next: PassageSessionState,
    saved: PassageView,
    held: boolean,
  ) => void;
  saveError: string | null;
  /** The header's save error; null clears it. */
  onSaveError: (message: string | null) => void;
  onDoneForToday: () => void;
}

/** Learning a passage piece by piece: warm-up, new verse, then the next one. */
export function LearnSession({
  packId,
  packName,
  view,
  now,
  text,
  progress,
  dispatchProgress,
  onLearned,
  saveError,
  onSaveError,
  onDoneForToday,
}: LearnSessionProps): JSX.Element {
  const introduceNext = useMutation(api.passageMemory.introduceNext);
  const recordAttempt = useMutation(api.passageMemory.recordAttempt);
  const [state, dispatch] = useReducer(
    learnSessionReducer,
    INITIAL_LEARN_SESSION,
  );
  const { held, reciting, ropeStart } = state;
  const refresher = useVerseRefresher();
  const session: PassageSessionState =
    progress.session.now === now
      ? progress.session
      : { ...progress.session, now };
  const { pieces, phase } = session;
  const carriedOver = useCarriedOverNotice(
    view._id,
    pieces,
    progress.status === "building",
  );

  const liveRecall = learnRecall({
    packName,
    session,
    reciting,
    text,
    ropeIndexes: ropeWindowPieceIndexes(
      pieces,
      reciting === "section" ? "section" : ropeStart,
      text.wordCounts,
    ),
  });
  const shownRecall = held ?? liveRecall;
  // The refresher's range: the shown card's pieces, to hint and score.
  const refresherSegments = (shownRecall?.pieceIndexes ?? []).flatMap(
    (index) => text.segments[index] ?? [],
  );
  const recall =
    shownRecall && refresher.isOpen
      ? learnRefresherRecall(shownRecall, refresherSegments, refresher)
      : shownRecall;
  const screen = learnScreen(session, state);
  const refreshable = isRefreshable(phase, reciting);

  /** The session with this passage's word counts, which decide its steps. */
  function countedSession(): PassageSessionState {
    return {
      ...progress.session,
      pieceWordCounts: text.wordCounts ?? progress.session.pieceWordCounts,
    };
  }

  async function startNextVerse(): Promise<boolean> {
    if (state.starting) return false;
    dispatch({ type: "starting" });
    // The server stamps the new verse due at its live clock, so a session
    // clock frozen when the app opened would read it as locked.
    const startedAt = syncSessionNow();
    const next = reducePassageSession(countedSession(), {
      type: "introduce",
      now: startedAt,
    });
    if (next.pendingMutation) {
      try {
        const saved = await introduceNext({
          packId,
          now: startedAt,
          tzOffsetMinutes: tzOffsetMinutesAt(startedAt),
          timeZone: getViewerTimeZone(),
        });
        dispatchProgress({
          type: "introduced",
          next,
          view: saved,
          now: startedAt,
        });
      } catch {
        onSaveError(START_VERSE_ERROR);
        dispatch({ type: "startFailed" });
        return false;
      }
    } else {
      dispatchProgress({ type: "stepped", session: next });
    }
    onSaveError(null);
    dispatch({ type: "started" });
    return true;
  }

  const autoStarted = useRef(false);
  const needsFirstVerse = screen === "first-verse";
  useEffect(() => {
    if (!needsFirstVerse || autoStarted.current) return;
    autoStarted.current = true;
    void startNextVerse().then((saved) => {
      if (!saved) autoStarted.current = false;
    });
    // Auto-start only the first verse of a new passage.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot
  }, [needsFirstVerse]);

  /** Log a try and adopt the passage it left. False when it didn't save. */
  async function saveTry(
    next: PassageSessionState,
    result: PassageRecallResult,
    isHeld: boolean,
  ): Promise<boolean> {
    const pending = next.pendingMutation;
    if (pending?.name !== "recordAttempt") {
      dispatchProgress({ type: "stepped", session: next });
      onSaveError(null);
      return true;
    }
    const attemptedAt = Date.now();
    try {
      const saved = await recordAttempt({
        packId,
        kind: pending.kind,
        quality: result.quality,
        accuracy: pending.accuracy,
        now: attemptedAt,
        tzOffsetMinutes: tzOffsetMinutesAt(attemptedAt),
        ...saveStamp(attemptedAt),
        durationMs: result.durationMs,
        pieceIndex: pending.pieceIndex,
        wordCount:
          pending.kind === "frontier"
            ? next.pieceWordCounts?.[pending.pieceIndex ?? 0]
            : undefined,
      });
      onLearned(next, saved, isHeld);
      onSaveError(null);
      return true;
    } catch {
      onSaveError(SAVE_ATTEMPT_ERROR);
      return false;
    }
  }

  async function grade(result: PassageRecallResult): Promise<boolean> {
    // The refresher is practice only: nothing is saved. It is the warm-up's or
    // the section recital's, before a try or after a logged miss (R32, R37).
    if (refresher.firstLetters) {
      const tryAgain = gradeFirstLetters(
        refresher,
        verseScores(result.tokens, passageVersesIn(refresherSegments)),
        result.accuracy < PASSAGE_PASS_ACCURACY,
      );
      dispatch({
        type: "refresherGraded",
        result: { kind: "first-letters", tryAgain },
      });
      return true;
    }
    if (refresher.isOpen) {
      dispatch({
        type: "refresherGraded",
        result: {
          kind: "practice",
          passedWarmup: reciting !== "section" && result.accuracy === 100,
        },
      });
      return true;
    }

    const next = reducePassageSession(countedSession(), {
      type: "attempt",
      accuracy: result.accuracy,
      tokens: result.tokens,
      pieceIndexes: liveRecall?.pieceIndexes,
      now: getSessionNow(),
    });
    // Freeze hint/prompt chrome on the pre-check snapshot, but adopt the
    // post-attempt journey fields so the progress bar and step label move as
    // soon as the check qualifies.
    const nextHeld =
      result.via === "typed" && liveRecall
        ? withJourneyProgress(liveRecall, next)
        : null;
    if (!(await saveTry(next, result, nextHeld !== null))) return false;
    dispatch({
      type: "graded",
      held: nextHeld,
      result: learnResult({ phase, reciting, accuracy: result.accuracy, next }),
    });
    return true;
  }

  function openRefresher(kind: "pre-try" | "after-miss") {
    // A logged result stays held under the refresher, so Continue still leads
    // where that try led.
    dispatch({ type: "resultCleared" });
    refresher.open(kind);
  }

  /** Continue (or Try again) on a result, or on a refresher step. */
  function continueAfterResult(): Promise<boolean> {
    const { result } = state;
    if (refresher.firstLetters) {
      dispatch({ type: "resultCleared" });
      const retry = result?.kind === "first-letters" && result.tryAgain;
      if (!retry) refresher.continueToNext();
      return Promise.resolve(true);
    }
    refresher.close();
    dispatch({ type: "continued", phase: progress.session.phase });
    dispatchProgress({ type: "continued" });
    if (result?.kind === "practice" && result.passedWarmup) skipWarmup();
    return Promise.resolve(true);
  }

  /** On to the day's step, without this optional recital. */
  function stepOn() {
    dispatchProgress({
      type: "stepped",
      session: reducePassageSession(countedSession(), {
        type: "continue",
        now: getSessionNow(),
      }),
    });
  }

  function skipWarmup() {
    stepOn();
    dispatch({ type: "warmupSkipped" });
  }

  function skipRecital() {
    stepOn();
    dispatch({ type: "recitalSkipped" });
  }

  const nextPiece = nextUnreachedPiece(pieces);
  const finishedPiece = latestLockedPiece(pieces, now);
  const finishedTitle = finishedPiece ? pieceCardTitle(finishedPiece) : null;

  function panel(): JSX.Element | null {
    switch (screen) {
      case "first-verse":
        return saveError ? (
          <NextVersePanel
            finishedTitle={null}
            nextTitle={
              nextPiece ? pieceCardTitle(nextPiece) : "the first verse"
            }
            onStart={() => void startNextVerse()}
            onDone={onDoneForToday}
            busy={state.starting}
          />
        ) : (
          <div className="flex justify-center py-16">
            <Loader2
              className="h-5 w-5 animate-spin text-muted-foreground"
              aria-label="Starting the first verse"
            />
          </div>
        );
      case "next-verse":
        return (
          <NextVersePanel
            finishedTitle={finishedTitle}
            nextTitle={nextPiece ? pieceCardTitle(nextPiece) : "the next verse"}
            onStart={() => void startNextVerse()}
            onDone={onDoneForToday}
            busy={state.starting}
          />
        );
      case "section":
        return (
          <SectionCompletePanel
            onRecite={() =>
              dispatch({ type: "reciteChosen", reciting: "section" })
            }
            onSkip={skipRecital}
          />
        );
      case "connect":
        return (
          <ConnectPanel
            title={connectPairTitle(
              (session.rehearsalRopeIndexes ?? [])
                .map((index) => pieces[index])
                .filter((piece): piece is PassagePiece => piece !== undefined),
            )}
            onRecite={() =>
              dispatch({ type: "reciteChosen", reciting: "connect" })
            }
            onSkip={skipRecital}
          />
        );
      case "done-today":
        return (
          <DoneTodayPanel
            description={
              settledPhase(session) === "budget-exhausted"
                ? BUDGET_EXHAUSTED_COPY
                : FRONTIER_LOCKED_COPY
            }
            finishedTitle={finishedTitle}
            canPractice={ropePieceIndexes(pieces).length >= 2}
            onPractice={() =>
              dispatchProgress({
                type: "stepped",
                session: {
                  ...progress.session,
                  phase: "rope",
                  pendingMutation: undefined,
                },
              })
            }
            onDone={onDoneForToday}
          />
        );
      case "recall":
        return recall ? recallCard(recall) : null;
    }
  }

  function recallCard(shown: PassageRecall): JSX.Element {
    const untriedWarmup =
      shown.mode === "rope" && phase === "rope" && !held && !refresher.isOpen;
    return (
      <div className="space-y-3">
        {untriedWarmup ? (
          <WarmupControls
            starts={warmupStarts(pieces, text.wordCounts)}
            start={ropeStart}
            onStart={(start) => dispatch({ type: "ropeStartChosen", start })}
            onSkip={skipWarmup}
          />
        ) : null}
        <SessionRecall
          recall={shown}
          view={view}
          phaseLabel={
            shown.mode === "frontier"
              ? stepShortLabel(shown.learnStage)
              : learnPhaseLabel(session)
          }
          refresher={refresher}
          onRefresher={
            refreshable &&
            !refresher.isOpen &&
            text.ready &&
            shown.versePlainText !== ""
              ? () => openRefresher("pre-try")
              : undefined
          }
          resultView={learnResultView(state.result, () =>
            openRefresher("after-miss"),
          )}
          onSubmit={grade}
          onContinueAfterResult={continueAfterResult}
        />
      </div>
    );
  }

  return (
    <>
      {carriedOver.notice ? (
        <CarriedOverNotice
          notice={carriedOver.notice}
          onDismiss={carriedOver.dismiss}
        />
      ) : null}
      {panel()}
    </>
  );
}

function learnResultView(
  result: LearnResult | null,
  onRefresher: () => void,
): PassageRecallResultView | null {
  switch (result?.kind) {
    case undefined:
      return null;
    case "refresher-offer":
      return { offer: needARefresher(onRefresher) };
    case "repair":
      return { mainLine: result.line };
    case "first-letters":
      return { firstLetters: true, tryAgain: result.tryAgain };
    case "practice":
      return PRACTICE_ONLY_RESULT;
  }
}
