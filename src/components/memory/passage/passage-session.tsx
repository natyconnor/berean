import { type JSX, type ReactNode, useEffect, useRef, useState } from "react";

import { PassageCompleteMoment } from "@/components/memory/celebrate/passage-complete-moment";
import { learnPhaseLabel } from "@/components/memory/passage/learn-session-model";
import { LearnSession } from "@/components/memory/passage/learn-session";
import {
  RECITE_IT_ALL_LABEL,
  refreshPieceIndexes,
  remainingAddsIn,
  tzOffsetMinutesAt,
  verseCountIn,
} from "@/components/memory/passage/passage-session-model";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { RefreshSession } from "@/components/memory/passage/refresh-session";
import { ReviewSession } from "@/components/memory/passage/review-session";
import type {
  PassageSummarySnapshot,
  SavedReview,
} from "@/components/memory/passage/review-session-model";
import { usePassageProgress } from "@/components/memory/passage/use-passage-progress";
import { usePassageText } from "@/components/memory/passage/use-passage-text";
import { SessionColumns } from "@/components/memory/practice/session-columns";
import {
  SessionHeaderProgress,
  type SessionProgress,
} from "@/components/memory/practice/session-header-progress";
import { PassageReviewSummary } from "@/components/memory/review-summary";
import { SessionBackButton } from "@/components/memory/session-back-button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLiveNow } from "@/hooks/use-live-now";
import {
  notePassageDismissedDueBadge,
  passageCountsInDueBadge,
} from "@/lib/due-badge-session";
import { MEMORY_HOME } from "@/lib/memory-exit";
import { isDueForReview } from "@/lib/memory-scheduler";
import type {
  PassageSessionPhase,
  PassageSessionState,
} from "@/lib/passage-session";
import {
  clearPassageStepInProgress,
  markPassageStepInProgress,
  releasePassageStepInProgress,
} from "@/lib/passage-step-resume";

import type { Id } from "../../../../convex/_generated/dataModel";

interface PassageSessionProps {
  packId: Id<"packs">;
  view: PassageView;
  packName: string;
  onExit: () => void;
  /**
   * "That's enough for today". Defaults to `onExit`. Global Learn uses this
   * to remember the pack was dismissed without treating the header Back the
   * same way.
   */
  onDoneForToday?: () => void;
  /** Header back button text, e.g. "Back to Memory". */
  backLabel?: string;
  /** Where Back goes. Home shows when this is not `/memory`. */
  exitHref?: string;
  /**
   * Header text and overall bar when this passage is one part of a session.
   * A function gets the share of today's new verses added so far.
   */
  progress?: SessionProgress | ((todayShare: number) => SessionProgress);
  /** A side column beside the passage, e.g. the rest of today's queue. */
  aside?: ReactNode;
  /**
   * Standalone Review: Continue after a saved review ends the session with a
   * summary instead of reciting the passage again.
   */
  endsAfterReview?: boolean;
  /**
   * ••• or summary Refresh on a passage: opens in the refresher. From
   * Review, its From memory try counts when a Memorized passage is due (R30);
   * from Practice it never does (R50, R51). On a Learning passage it covers
   * only the learned verses and saves nothing (R39). Continue on that result
   * leaves with `onExit`.
   */
  refresh?: "review" | "practice";
  /** Coming back from a summary Refresh: that summary, as it was. */
  restoredSummary?: PassageSummarySnapshot;
}

/** Which session a passage opens in. Decided once, when it opens. */
type Opening =
  | { kind: "learn" }
  | { kind: "review"; practiceOnly: boolean }
  | {
      kind: "refresh";
      openAs: "pre-try" | "practice";
      learnedPieces: number[] | null;
    };

function openingFor(
  view: PassageView,
  refresh: PassageSessionProps["refresh"],
  now: number,
): Opening {
  const { status } = view;
  if (status === "building") {
    return refresh
      ? {
          kind: "refresh",
          openAs: "practice",
          learnedPieces: refreshPieceIndexes(status, view.pieces),
        }
      : { kind: "learn" };
  }
  const due = isDueForReview({ status, dueAt: view.dueAt }, now);
  return refresh
    ? {
        kind: "refresh",
        openAs: refresh === "review" && due ? "pre-try" : "practice",
        learnedPieces: null,
      }
    : { kind: "review", practiceOnly: !due };
}

/**
 * One passage's session. It opens as Learn, Review or Refresh, and keeps what
 * they share: the header, the passage's text and progress, the review summary
 * and the by-heart moment. Learn hands over to Review in place once the
 * passage is known by heart.
 */
export function PassageSession({
  packId,
  view,
  packName,
  onExit,
  onDoneForToday,
  backLabel = "Back to Memory",
  exitHref,
  progress: headerProgress,
  aside,
  endsAfterReview = false,
  refresh,
  restoredSummary,
}: PassageSessionProps): JSX.Element {
  const now = useLiveNow();
  const [opening] = useState(() => openingFor(view, refresh, now));
  const learnedPieces =
    opening.kind === "refresh" ? opening.learnedPieces : null;
  const { progress, dispatch, learned, reviewed } = usePassageProgress({
    view,
    packName,
    now,
  });
  const { session, moment } = progress;
  const text = usePassageText(view.pieces, learnedPieces?.length);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [summary, setSummary] = useState<SavedReview | null>(
    restoredSummary ?? null,
  );
  const [addsAtOpen] = useState(() => remainingAddsIn(session));

  // A Learning passage's Refresh is no step of its Learning session, so it
  // leaves the step marker be.
  const isStep = learnedPieces === null;
  useStepInProgress(packId, session.phase, isStep);

  function endStep() {
    if (isStep) clearPassageStepInProgress(packId);
  }
  function leaveSession() {
    endStep();
    onExit();
  }
  function finishForToday() {
    endStep();
    notePassageDismissedDueBadge(
      packId,
      passageCountsInDueBadge(
        {
          status: progress.status,
          dueAt: view.dueAt,
          pieces: session.pieces,
          addsOnDay: session.addsOnDay,
          addDayKey: session.addDayKey,
        },
        now,
        tzOffsetMinutesAt(now),
      ),
    );
    (onDoneForToday ?? onExit)();
  }
  function adoptPractice(saved: PassageView) {
    dispatch({ type: "practiced", view: saved });
  }

  function openSession(): JSX.Element {
    if (opening.kind === "refresh") {
      return (
        <RefreshSession
          packId={packId}
          packName={packName}
          view={view}
          text={text}
          progress={progress}
          openAs={opening.openAs}
          learnedPieces={opening.learnedPieces}
          onReviewed={reviewed}
          onPracticed={adoptPractice}
          onLeave={leaveSession}
        />
      );
    }
    if (progress.learning) {
      return (
        <LearnSession
          packId={packId}
          packName={packName}
          view={view}
          now={now}
          text={text}
          progress={progress}
          dispatchProgress={dispatch}
          onLearned={learned}
          saveError={saveError}
          onSaveError={setSaveError}
          onDoneForToday={finishForToday}
        />
      );
    }
    return (
      <ReviewSession
        packId={packId}
        packName={packName}
        view={view}
        now={now}
        text={text}
        progress={progress}
        practiceOnly={opening.kind === "review" && opening.practiceOnly}
        onReviewed={reviewed}
        onPracticed={adoptPractice}
        onSaveError={setSaveError}
        onContinue={(saved) => {
          if (endsAfterReview && saved) setSummary(saved);
        }}
        onLeave={leaveSession}
      />
    );
  }

  return (
    <PassageSessionShell
      phaseLabel={
        // A Learning passage's Refresh names its step on the card only, with
        // no Learning phase (no warm-up chrome) in the header.
        summary || learnedPieces
          ? undefined
          : progress.status === "building"
            ? learnPhaseLabel({ ...session, now })
            : RECITE_IT_ALL_LABEL
      }
      packName={packName}
      onExit={leaveSession}
      onHome={endStep}
      backLabel={backLabel}
      exitHref={exitHref}
      progress={
        typeof headerProgress === "function"
          ? headerProgress(todayShare(addsAtOpen, session))
          : headerProgress
      }
      saveError={saveError}
      aside={aside}
    >
      {summary ? (
        <PassageReviewSummary
          title={packName}
          attempts={summary.attempts}
          dueAt={summary.dueAt}
          onDone={leaveSession}
          refresh={{
            packId,
            references: text.references,
            status: summary.status,
            returnTo: exitHref ?? MEMORY_HOME,
          }}
          restored={restoredSummary !== undefined}
        />
      ) : (
        openSession()
      )}

      {moment === "showing" || (moment === "owed" && text.ready) ? (
        <PassageCompleteMoment
          packId={packId}
          title={packName}
          verseCount={verseCountIn(session.pieces)}
          createdAt={view.createdAt}
          startedOverAt={view.startedOverAt}
          segments={text.segments}
          onDone={
            moment === "owed"
              ? () => dispatch({ type: "momentSeen" })
              : finishForToday
          }
        />
      ) : null}
    </PassageSessionShell>
  );
}

/** How much of the new verses left at opening have been added, 0 to 1. */
function todayShare(addsAtOpen: number, session: PassageSessionState): number {
  if (addsAtOpen <= 0) return 0;
  const added = addsAtOpen - remainingAddsIn(session);
  return Math.min(Math.max(added / addsAtOpen, 0), 1);
}

/**
 * Mark the day's step as in progress, so a reload resumes it. The step starts
 * once warm-up ends. Until then (warm-up, or a stall-repair inside it) a
 * reload restarts the warm-up, so leave no marker.
 */
function useStepInProgress(
  packId: Id<"packs">,
  phase: PassageSessionPhase,
  enabled: boolean,
): void {
  const started = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    if (phase === "passage-complete") {
      clearPassageStepInProgress(packId);
      return;
    }
    if (phase !== "rope" && phase !== "stall-repair") started.current = true;
    if (!started.current) return;
    markPassageStepInProgress(packId);
    return () => {
      releasePassageStepInProgress(packId);
    };
  }, [packId, phase, enabled]);
}

function PassageSessionShell({
  phaseLabel,
  packName,
  onExit,
  onHome,
  backLabel,
  exitHref,
  progress,
  saveError,
  aside,
  children,
}: {
  /** Left off on a summary, which names the session but no step. */
  phaseLabel?: string;
  packName: string;
  onExit: () => void;
  onHome?: () => void;
  backLabel: string;
  exitHref?: string;
  progress?: SessionProgress;
  saveError: string | null;
  aside?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="shrink-0 border-b px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <SessionBackButton
            onExit={onExit}
            onHome={onHome}
            label={backLabel}
            exitHref={exitHref}
          />
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg tracking-tight">
            {phaseLabel === undefined ? (
              <span className="truncate font-semibold">{packName}</span>
            ) : (
              <>
                <span
                  className="shrink-0 font-semibold"
                  role="status"
                  aria-label={`Session phase: ${phaseLabel}`}
                >
                  {phaseLabel}
                </span>
                <span aria-hidden className="text-muted-foreground">
                  ·
                </span>
                <span className="truncate font-medium text-muted-foreground">
                  {packName}
                </span>
              </>
            )}
          </h1>
          {progress ? <SessionHeaderProgress progress={progress} /> : null}
        </div>
      </header>
      {saveError ? (
        <div
          role="alert"
          className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-5 py-2 text-sm text-destructive"
        >
          {saveError}
        </div>
      ) : null}
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 pt-6 pb-24">
          <SessionColumns aside={aside}>{children}</SessionColumns>
        </div>
      </ScrollArea>
    </div>
  );
}
