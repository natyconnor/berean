import {
  type JSX,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, useReducedMotion } from "framer-motion";
import { useQuery } from "convex-helpers/react/cache";

import { useEsvCompositePassage } from "@/hooks/use-esv-composite-passage";
import { useEsvReference } from "@/hooks/use-esv-reference";
import { useLiveNow } from "@/hooks/use-live-now";
import { getViewerTimeZone, withViewerTimeZone } from "@/lib/viewer-timezone";
import { nextStepCopy } from "@/lib/memorize-plan";
import { withReturn } from "@/lib/memory-return";
import {
  isDueForReview,
  isLearningLocked,
  isLearningPhase,
  isReviewPhase,
} from "@/lib/memory-scheduler";
import {
  hasSessionWorkLeft,
  practiceMoreStage,
  type DueInReview,
  type MemorySessionKind,
} from "@/lib/memory-session";
import {
  orderSessionVerses,
  sessionClusterCount,
} from "@/lib/memory-session-order";
import type { PracticeOrder } from "@/lib/practice-order";
import {
  averageReviewAccuracy,
  type ReviewSessionAttempt,
} from "@/lib/review-session-attempts";
import { countVerseWords } from "@/lib/verse-hint";
import {
  normalizeReps,
  normalizeStageIndex,
  normalizeStatus,
} from "@/lib/verse-practice-progress";

import { api } from "../../../../convex/_generated/api";
import type { VerseRef } from "../../../../shared/verse-ref";
import { verseRefKey } from "../../../../shared/verse-ref-key";
import { DueInReviewNotice } from "./due-in-review-notice";
import {
  reviewedOutcomeLine,
  scheduleFieldsFrom,
  scheduleSnapshotFrom,
  sessionLabelFor,
} from "./practice-board-helpers";
import type {
  OrderedVerse,
  PracticeRunState,
  PracticeVerse,
  VerseProgress,
} from "./practice-board-types";
import { usePassageStale } from "../passage/use-passage-review";
import { useLeaveBoard } from "./use-leave-board";
import { usePracticeSaves, type PracticeSaveCard } from "./use-practice-saves";
import type { JourneyBarFill } from "./learning-journey-bar";
import { PracticeCard } from "./practice-card";
import { PracticeShell } from "./practice-shell";
import { PracticeShuffleOverlay } from "./practice-shuffle-overlay";
import { PracticeVerseRail } from "./practice-verse-rail";
import { ReviewSummary } from "../review-summary";
import { SessionComplete, type SessionCompleteVerse } from "./session-complete";
import {
  resolveSessionProgress,
  type SessionProgressSource,
} from "@/lib/session-progress";

export type { PracticeRunState, PracticeVerse } from "./practice-board-types";

/** What a run hands up when it is one part of a longer session. */
export interface PracticeSessionResult {
  /** Every verse the run held, with the step it landed on. */
  verses: SessionCompleteVerse[];
  /** Review grades, in session order. */
  attempts: ReviewSessionAttempt[];
}

/** What the board gives a sidebar that replaces its own. */
export interface PracticeRailApi {
  changeOrder: (order: PracticeOrder) => void;
  /**
   * Take the learner off this board with `go`, once a save in flight and a
   * held miss have settled and been reported with `onRunStateChange`.
   */
  leaveBoard: (go: () => void) => void;
}

export interface PracticeBoardProps {
  /** Learning advances today's ladder; Practice is optional graduated recall. */
  kind: MemorySessionKind;
  /** The verse set to practice (e.g. the user's hearted verses or a pack). */
  verses: ReadonlyArray<PracticeVerse>;
  /** Human-readable name for the set being practiced. */
  scopeLabel: string;
  /** Leave the session for where it started. */
  onExit: () => void;
  /** Header back button text, e.g. "Back to Memory". */
  backLabel?: string;
  /** Where Back goes. Home shows when this is not `/memory`. */
  exitHref?: string;
  /** The end-of-session card's primary action. */
  exitLabel?: string;
  /** Where this session returns; Extra practice and per-verse Practice return there too. */
  returnTo?: string;
  /** Something is memorized, so the summary can offer Extra practice. */
  hasMemorized?: boolean;
  /** Practice only: the due verses this run left to Review. */
  dueInReview?: DueInReview;
  /** Verses still due after this run (Review summary only). */
  remainingDue?: number;
  /** Restart the review queue when more verses are still due. */
  onContinueSession?: () => void;
  /**
   * Header text and overall bar when this run is one part of a session. A
   * function gets how many of this run's verses are done.
   */
  progress?: SessionProgressSource;
  /** One part of a longer session: hand the results up instead of a summary. */
  onComplete?: (result: PracticeSessionResult) => void;
  /** Replaces the board's own sidebar. */
  rail?: (api: PracticeRailApi) => ReactNode;
  /** Card id to open first; the first card in order when absent or unknown. */
  initialVerseId?: string;
  /**
   * ••• Refresh: the card opens in the refresher, and Continue on its From
   * memory result leaves the run for where it started.
   */
  refresh?: boolean;
  /** The card now on screen, after a rail pick, Next, or Shuffle. */
  onCurrentVerseId?: (id: string) => void;
  /** When set, this run reads card order from the session instead of its own. */
  orderedIds?: readonly string[];
  /** When set, this is the card on screen. */
  shownId?: string;
  /** Ask the session to show another card from the shared list. */
  onShow?: (id: string) => void;
  /** Ask the session to reshuffle or restore Scripture order. */
  onSessionOrderChange?: (order: PracticeOrder) => void;
  /** Pick a run back up where it was left. Read once, at mount. */
  runState?: PracticeRunState;
  /** Every change to the run's state, with the results so far. */
  onRunStateChange?: (
    state: PracticeRunState,
    result: PracticeSessionResult,
  ) => void;
}

const NO_COMPOSITE_MEMBERS: VerseRef[] = [];

/** Long enough for `PracticeShuffleOverlay` to deal its cards. */
const SHUFFLE_DURATION_MS = 750;

/**
 * Shared Learning / Practice / Review board: one verse card at a time, a
 * verse rail to jump around, a Shuffle / In-order toggle, and prev/next
 * navigation. "In order" is canonical Bible order. Shuffle permutes chapter
 * (and pack) blocks only — verses learned together stay in Scripture order.
 *
 * Learning and Review attempts count fully; a Practice try records nothing.
 * The card is driven entirely by the server's
 * `learnStage` + `stageReps`: a Read prime, then the fading support bands
 * (Guided → Challenge → From Memory) that re-randomize and thin their hints per
 * rep. Each recorded attempt adopts the returned `learnStage`/`stageReps`, so
 * the dial advances (exact), holds (close), or steps support back up (off)
 * live in-session.
 */
export function PracticeBoard({
  kind,
  verses,
  scopeLabel,
  onExit,
  backLabel,
  exitHref,
  exitLabel = "Done",
  returnTo,
  hasMemorized = false,
  dueInReview,
  remainingDue,
  onContinueSession,
  progress,
  onComplete,
  rail,
  initialVerseId,
  refresh = false,
  onCurrentVerseId,
  orderedIds,
  shownId,
  onShow,
  onSessionOrderChange,
  runState,
  onRunStateChange,
}: PracticeBoardProps): JSX.Element {
  const reduceMotion = useReducedMotion();
  const now = useLiveNow();
  const [order, setOrder] = useState<PracticeOrder>("in-order");
  // Bumped each time the user (re-)selects Shuffle so repeated presses reshuffle
  // deterministically without depending on Math.random().
  const [seed, setSeed] = useState(0);
  const [shuffleNonce, setShuffleNonce] = useState(0);
  const [isShuffling, setIsShuffling] = useState(false);
  const [cardSaving, setCardSaving] = useState(false);
  const sessionLabel = sessionLabelFor(kind);
  const isReview = kind === "review";

  // Snapshot the practice set once when the board mounts. Like ReviewPlayer
  // freezing its due queue, this keeps mid-session heart changes (which mutate
  // the live `verses` prop) from swapping the verse at the current index —
  // especially dangerous under Shuffle, where the order would silently shift.
  const [baseVerses] = useState<OrderedVerse[]>(() =>
    verses.map((verse) => {
      const status = normalizeStatus(verse.status);
      const learnStage = normalizeStageIndex(verse.learnStage);
      // Practice more: a Learning verse in Practice runs the step it cleared
      // today from its start. Nothing records, so this never moves.
      const practiceMore = kind === "practice" && isLearningPhase(status);
      return {
        id: verse.composite
          ? `unified:${verse.composite.packId}`
          : verseRefKey(verse.reference),
        verseRefId: verse.verseRefId,
        reference: verse.reference,
        composite: verse.composite,
        learnStage: practiceMore ? practiceMoreStage(learnStage) : learnStage,
        stageReps: practiceMore ? 0 : normalizeReps(verse.stageReps ?? 0),
        status,
        dueAt: verse.dueAt ?? now,
        lastReviewedAt: verse.lastReviewedAt,
        ...scheduleFieldsFrom(verse),
      };
    }),
  );

  const saves = usePracticeSaves({
    kind,
    scopeLabel,
    verses: baseVerses,
    runState,
    now,
  });
  const { progressByVerseId, attempts: sessionAttempts, gradedIds } = saves;
  // Set once every verse has spent its turn and the learner moves on from the
  // last one, so the run ends on a summary instead of a dead card. A run
  // picked back up with nothing left ends straight away.
  const [finished, setFinished] = useState(
    () =>
      runState !== undefined &&
      baseVerses.every(
        (verse) =>
          !hasSessionWorkLeft(kind, progressByVerseId[verse.id] ?? verse, now),
      ),
  );

  const orderedVerses = useMemo(() => {
    if (orderedIds && orderedIds.length > 0) {
      const byId = new Map(baseVerses.map((verse) => [verse.id, verse]));
      const seen = new Set<string>();
      const next: OrderedVerse[] = [];
      for (const id of orderedIds) {
        const verse = byId.get(id);
        if (verse && !seen.has(id)) {
          next.push(verse);
          seen.add(id);
        }
      }
      for (const verse of baseVerses) {
        if (!seen.has(verse.id)) next.push(verse);
      }
      return next;
    }
    return orderSessionVerses(baseVerses, order, seed);
  }, [baseVerses, order, seed, orderedIds]);
  const [currentId, setCurrentId] = useState(
    () => initialVerseId ?? orderedVerses[0]?.id,
  );

  // The rail (and shuffle overlay) need each verse's *live* progress — the
  // frozen `baseVerses` never moves, so without this the rail dot would stay
  // stuck at whatever band the verse was at when Practice opened.
  const railVerses = useMemo(
    () =>
      orderedVerses.map((verse) => {
        const progress = progressByVerseId[verse.id];
        return {
          ...verse,
          // A composite row stands for the whole pack, so it is labeled with
          // the pack name rather than one member's reference.
          label: verse.composite
            ? (verse.composite.packName ?? scopeLabel)
            : undefined,
          learnStage: progress?.learnStage ?? verse.learnStage,
          stageReps: progress?.stageReps ?? verse.stageReps,
          status: progress?.status ?? verse.status,
          dueAt: progress?.dueAt ?? verse.dueAt,
          lastReviewedAt: progress?.lastReviewedAt ?? verse.lastReviewedAt,
          locked: !hasSessionWorkLeft(
            kind,
            {
              status: progress?.status ?? verse.status,
              dueAt: progress?.dueAt ?? verse.dueAt,
              lastReviewedAt: progress?.lastReviewedAt ?? verse.lastReviewedAt,
            },
            now,
          ),
        };
      }),
    [orderedVerses, progressByVerseId, now, kind, scopeLabel],
  );

  // What the summary lists: each verse where it landed, flagged when it
  // moved from learning into review during this run.
  const sessionVerses = useMemo<SessionCompleteVerse[]>(() => {
    const startedInReview = new Set(
      baseVerses
        .filter((verse) => isReviewPhase(verse.status))
        .map((verse) => verse.id),
    );
    return railVerses.map((verse) => ({
      id: verse.id,
      reference: verse.reference,
      learnStage: verse.learnStage,
      status: verse.status,
      dueAt: verse.dueAt,
      lastReviewedAt: verse.lastReviewedAt,
      justMemorized:
        isReviewPhase(verse.status) && !startedInReview.has(verse.id),
    }));
  }, [baseVerses, railVerses]);

  const activeId = shownId ?? currentId;
  const foundIndex = orderedVerses.findIndex((verse) => verse.id === activeId);
  const boundedIndex =
    orderedVerses.length === 0 ? 0 : foundIndex >= 0 ? foundIndex : 0;
  const currentVerse = orderedVerses[boundedIndex] ?? null;
  const currentProgress: VerseProgress = currentVerse
    ? (progressByVerseId[currentVerse.id] ?? {
        learnStage: currentVerse.learnStage,
        stageReps: currentVerse.stageReps,
        status: currentVerse.status,
        dueAt: currentVerse.dueAt,
        lastReviewedAt: currentVerse.lastReviewedAt,
        ...scheduleFieldsFrom(currentVerse),
      })
    : {
        learnStage: 0,
        stageReps: 0,
        status: "learning",
        dueAt: now,
      };

  // The active card's passage: one concatenated recitation, even when it sits
  // next to ordinary verses in the global review queue.
  const composite = currentVerse?.composite ?? null;
  // Practice more on a locked Learning verse: practice only, and the lock
  // that ended today's step does not apply.
  const practiceMore =
    kind === "practice" &&
    composite === null &&
    isLearningPhase(currentProgress.status);
  // Soft lock drives the card's "up next tomorrow" chrome; work-left drives
  // navigation, so a verse that graduates mid-session also hands off cleanly.
  const currentLocked = !practiceMore && isLearningLocked(currentProgress, now);
  const currentHasWorkLeft = hasSessionWorkLeft(kind, currentProgress, now);
  // A pending retry is still due, so only a review that rescheduled (or
  // lapsed) locks; Practice stays repeatable.
  const currentReviewed =
    isReview &&
    currentVerse !== null &&
    gradedIds.has(currentVerse.id) &&
    !currentHasWorkLeft;
  const [journeyPreview, setJourneyPreview] = useState<{
    from: JourneyBarFill;
    to: JourneyBarFill;
  } | null>(null);

  // Practice never changes progress (R44), even on a verse that comes due while
  // it is open. A ••• Refresh counts only on a due verse in Review (R18, R19),
  // so a reload after it counted is practice.
  const practiceOnly =
    kind === "practice" ||
    (refresh &&
      composite === null &&
      isReviewPhase(currentProgress.status) &&
      !isDueForReview(currentProgress, now));
  const compositePassage = useEsvCompositePassage(
    composite?.members ?? NO_COMPOSITE_MEMBERS,
    { enabled: composite !== null },
  );
  // A due Memorized passage in Review: S11's held miss and refresher run on
  // its one card (S16). Its shaky verses come from the passage itself.
  const reviewPassage =
    isReview &&
    composite !== null &&
    (composite.passageStatus === "reviewing" ||
      composite.passageStatus === "mastered")
      ? composite
      : null;
  const passageView = useQuery(
    api.passageMemory.getForPack,
    reviewPassage
      ? withViewerTimeZone({
          packId: reviewPassage.packId,
          now,
          tzOffsetMinutes: new Date(now).getTimezoneOffset(),
        })
      : "skip",
  );
  // Stale by the same rule as the passage's own Review page (R48, AC10).
  const passageStale = usePassageStale(
    reviewPassage &&
      (passageView?.status === "reviewing" ||
        passageView?.status === "mastered")
      ? {
          packId: reviewPassage.packId,
          status: passageView.status,
          dueAt: passageView.dueAt,
          intervalDays: passageView.intervalDays,
          startedOverAt: passageView.startedOverAt,
        }
      : null,
    now,
  );
  // Shaky verses and the held miss's weak ones; with none, every verse.
  const passageHint =
    reviewPassage && passageView
      ? {
          segments: compositePassage.segments,
          targets: saves.passageHintTargets(passageView.shakyVerses ?? []),
        }
      : undefined;

  // Fetch the active verse's text (cache-shared with PracticeCard) so the rail
  // and card can show a length-accurate journey bar via learningJourneyFraction.
  const { data: activeVerseData } = useEsvReference(
    composite ? null : (currentVerse?.reference ?? null),
  );
  const currentWordCount = useMemo(() => {
    if (composite) {
      return compositePassage.text === ""
        ? undefined
        : countVerseWords(compositePassage.text);
    }
    return activeVerseData
      ? countVerseWords(activeVerseData.verses.map((v) => v.text).join(" "))
      : undefined;
  }, [activeVerseData, composite, compositePassage.text]);

  useEffect(() => {
    if (!isShuffling) return;
    const timer = window.setTimeout(
      () => setIsShuffling(false),
      SHUFFLE_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isShuffling, shuffleNonce]);

  const currentVerseId = currentVerse?.id;
  const reportCurrentVerseId = useEffectEvent((id: string) => {
    onCurrentVerseId?.(id);
  });
  useEffect(() => {
    if (currentVerseId) reportCurrentVerseId(currentVerseId);
  }, [currentVerseId]);

  // The session's scroll area outlives each verse's card, so a new verse
  // would open wherever the last one left the page. Start it at the top,
  // before it paints and before its answer box takes focus.
  const scrollViewportRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollViewportRef.current) scrollViewportRef.current.scrollTop = 0;
  }, [currentVerseId]);

  const reportRunState = useEffectEvent(
    (state: PracticeRunState, result: PracticeSessionResult) => {
      onRunStateChange?.(state, result);
    },
  );
  useEffect(() => {
    reportRunState(
      {
        progress: progressByVerseId,
        attempts: sessionAttempts,
        graded: [...gradedIds],
      },
      { verses: sessionVerses, attempts: sessionAttempts },
    );
  }, [progressByVerseId, sessionAttempts, gradedIds, sessionVerses]);

  // Reported after the render that marks the run finished, so the last
  // adopted schedule is in `railVerses`.
  const completionReported = useRef(false);
  useEffect(() => {
    if (!finished || !onComplete || completionReported.current) return;
    completionReported.current = true;
    onComplete({ verses: sessionVerses, attempts: sessionAttempts });
  }, [finished, onComplete, sessionVerses, sessionAttempts]);

  function showVerse(id: string) {
    setIsShuffling(false);
    setJourneyPreview(null);
    if (onShow) onShow(id);
    else setCurrentId(id);
  }

  function handleOrderChange(nextOrder: PracticeOrder) {
    setOrder(nextOrder);
    onSessionOrderChange?.(nextOrder);
    if (nextOrder === "shuffle") {
      if (!onSessionOrderChange) setSeed((value) => value + 1);
      setShuffleNonce((value) => value + 1);
      if (!reduceMotion) setIsShuffling(true);
    } else {
      setIsShuffling(false);
    }
  }

  function handleSelectVerse(id: string) {
    if (orderedVerses.some((verse) => verse.id === id)) showVerse(id);
  }

  function advancePastCurrentVerse() {
    const nextAvailable = railVerses.findIndex(
      (verse, index) => index !== boundedIndex && !verse.locked,
    );
    const nextId =
      nextAvailable >= 0 ? railVerses[nextAvailable]?.id : undefined;
    if (nextId) {
      showVerse(nextId);
      return;
    }
    setFinished(true);
  }

  // From a spent card opened read-only: the next card after it with work
  // left, wrapping, or -1 when the run has nothing left.
  let nextOpenIndex = -1;
  for (let step = 1; step < railVerses.length; step += 1) {
    const index = (boundedIndex + step) % railVerses.length;
    if (railVerses[index]?.locked === false) {
      nextOpenIndex = index;
      break;
    }
  }

  function leaveSpentVerse() {
    const nextId =
      nextOpenIndex >= 0 ? railVerses[nextOpenIndex]?.id : undefined;
    if (nextId) {
      showVerse(nextId);
      return;
    }
    setFinished(true);
  }

  const leaveHeldRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const leaveBoard = useLeaveBoard(leaveHeldRef, cardSaving);
  const shellProps = {
    sessionLabel,
    scopeLabel,
    onExit: () => {
      void leaveHeldRef.current?.();
      onExit();
    },
    onHome: () => {
      void leaveHeldRef.current?.();
    },
    backLabel,
    exitHref,
    backDisabled: cardSaving,
    progress: resolveSessionProgress(progress, {
      done: railVerses.filter((verse) => verse.locked).length,
      total: railVerses.length,
    }),
  };

  if (orderedVerses.length === 0 || !currentVerse) {
    return (
      <PracticeShell {...shellProps}>
        <div className="rounded-xl border bg-card px-4 py-12 text-center">
          <p className="text-sm text-muted-foreground">
            No verses are available for {sessionLabel.toLowerCase()}.
          </p>
        </div>
      </PracticeShell>
    );
  }

  if (finished) {
    // The enclosing session shows the next part once the results are up.
    if (onComplete)
      return <PracticeShell {...shellProps}>{null}</PracticeShell>;

    const averageAccuracy = averageReviewAccuracy(sessionAttempts);
    const extraPracticeHref =
      kind !== "practice" &&
      (hasMemorized || railVerses.some((verse) => isReviewPhase(verse.status)))
        ? withReturn("/memory/practice", returnTo ?? "/memory")
        : undefined;

    return (
      <PracticeShell {...shellProps}>
        {isReview ? (
          <ReviewSummary
            attempts={sessionAttempts}
            averageAccuracy={averageAccuracy}
            remaining={remainingDue}
            onDone={onExit}
            onContinue={remainingDue ? onContinueSession : undefined}
            doneLabel={exitLabel}
            extraPracticeHref={extraPracticeHref}
            returnTo={returnTo}
          />
        ) : (
          <SessionComplete
            verses={sessionVerses}
            exitLabel={exitLabel}
            onExit={onExit}
            extraPracticeHref={extraPracticeHref}
            returnTo={returnTo}
          />
        )}
      </PracticeShell>
    );
  }

  const saveCard: PracticeSaveCard = {
    verse: currentVerse,
    progress: currentProgress,
    practiceOnly,
    reviewPassage,
    segments: compositePassage.segments,
  };

  return (
    <PracticeShell {...shellProps} viewportRef={scrollViewportRef}>
      {dueInReview ? <DueInReviewNotice {...dueInReview} /> : null}
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="order-2 md:order-1">
          <div className="relative">
            <PracticeCard
              key={currentVerse.id}
              sessionLabel={sessionLabel}
              reference={currentVerse.reference}
              verseRefId={currentVerse.verseRefId}
              learnStage={currentProgress.learnStage}
              stageReps={currentProgress.stageReps}
              status={currentProgress.status}
              scheduleSnapshot={scheduleSnapshotFrom(currentProgress)}
              locked={currentLocked}
              nextStep={nextStepCopy(currentProgress, now, getViewerTimeZone())}
              reviewedOutcome={
                currentReviewed
                  ? reviewedOutcomeLine(currentProgress, now)
                  : undefined
              }
              onLeaveDone={leaveSpentVerse}
              leaveDoneLabel={nextOpenIndex >= 0 ? "Next" : "Continue"}
              position={boundedIndex}
              total={orderedVerses.length}
              isReview={isReview}
              reviewItem={
                composite?.passageStatus === "reviewing" ||
                composite?.passageStatus === "mastered"
                  ? "passage"
                  : "verse"
              }
              composite={
                composite
                  ? {
                      title: composite.packName ?? scopeLabel,
                      // The verses the learner actually recites, not the number
                      // of memory units they were learned in.
                      verseCount: composite.members.reduce(
                        (total, member) =>
                          total + member.endVerse - member.startVerse + 1,
                        0,
                      ),
                      text: compositePassage.text,
                      segments: compositePassage.segments,
                      // A Today passage card also waits for its shaky verses.
                      loading:
                        compositePassage.loading ||
                        (reviewPassage !== null && passageView === undefined),
                      error: compositePassage.error,
                      retry: compositePassage.retry,
                    }
                  : null
              }
              offerRefresher={isReview || kind === "practice"}
              practiceOnly={practiceOnly}
              onRefreshDone={refresh ? shellProps.onExit : undefined}
              onDone={practiceMore ? shellProps.onExit : undefined}
              leaveHeldRef={leaveHeldRef}
              onSavingChange={setCardSaving}
              passageHint={passageHint}
              passageStale={passageStale === true}
              onJourneyPreview={setJourneyPreview}
              onRecord={(...tried) => saves.record(saveCard, ...tried)}
              onHold={(...tried) => saves.hold(saveCard, ...tried)}
              onApplyHeld={(...held) => saves.applyHeld(saveCard, ...held)}
              advancesOnContinue={!currentHasWorkLeft}
              onContinueAfterHeld={advancePastCurrentVerse}
              onContinueAfterResult={() => {
                // A spent verse (learning lock, or a review that just
                // rescheduled) should hand off to the next verse that still
                // has a session left rather than parking on a dead end.
                if (currentHasWorkLeft) return;
                advancePastCurrentVerse();
              }}
            />
            <AnimatePresence>
              {isShuffling && (
                <PracticeShuffleOverlay
                  key={`practice-shuffle-${shuffleNonce}`}
                  sessionLabel={sessionLabel}
                  verses={railVerses}
                  firstVerse={
                    railVerses.find((v) => v.id === currentVerse.id) ??
                    currentVerse
                  }
                />
              )}
            </AnimatePresence>
          </div>
        </div>
        <div className="order-1 space-y-3 md:order-2">
          {rail ? (
            rail({ changeOrder: handleOrderChange, leaveBoard })
          ) : (
            <PracticeVerseRail
              sessionLabel={sessionLabel}
              verses={railVerses}
              activeId={currentVerse.id}
              onSelectVerse={handleSelectVerse}
              order={order}
              onOrderChange={handleOrderChange}
              shuffleNonce={shuffleNonce}
              currentLearnStage={
                journeyPreview?.to.learnStage ?? currentProgress.learnStage
              }
              currentStageReps={
                journeyPreview?.to.stageReps ?? currentProgress.stageReps
              }
              currentStatus={
                journeyPreview?.to.status ?? currentProgress.status
              }
              currentIntervalDays={
                journeyPreview?.to.intervalDays ?? currentProgress.intervalDays
              }
              currentEase={journeyPreview?.to.ease ?? currentProgress.ease}
              currentWordCount={currentWordCount}
              currentLocked={currentLocked}
              currentFrom={journeyPreview?.from}
              showProgress={!practiceMore}
              allowReorder={sessionClusterCount(baseVerses) > 1}
            />
          )}
        </div>
      </div>
    </PracticeShell>
  );
}
