import { type ReactNode, useMemo, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft, SearchX, Sparkles } from "lucide-react";

import {
  packLearningSessionVerses,
  packReviewSessionVerses,
} from "@/components/memory/pack-session-verses";
import { PassageSession } from "@/components/memory/passage/passage-session";
import { MemorySessionRunner } from "@/components/memory/practice/memory-session-runner";
import type { PracticeVerse } from "@/components/memory/practice/practice-board";
import {
  PracticeEmptyState,
  SessionLoading,
} from "@/components/memory/session-empty-states";
import { toPracticeVerse } from "@/components/memory/to-practice-verse";
import { Button } from "@/components/ui/button";
import { useLeftoverHeldAttemptsReady } from "@/hooks/use-apply-leftover-held-attempts";
import { useFrozenQuery } from "@/hooks/use-frozen-query";
import { useLastLoaded } from "@/hooks/use-last-loaded";
import { useLiveNow } from "@/hooks/use-live-now";
import { useMemoryExit } from "@/hooks/use-memory-back";
import { usePassageRefreshExit } from "@/components/memory/use-start-verse-refresh";
import {
  dismissLearnPackForToday,
  learnDismissDayKey,
} from "@/lib/learn-dismissed-packs";
import { isReviewPhase } from "@/lib/memory-scheduler";
import { withReturn } from "@/lib/memory-return";
import {
  isMemorySessionCandidate,
  isReviewSessionCandidate,
  type DueInReview,
  type MemorySessionKind,
} from "@/lib/memory-session";
import { sortSessionVerses } from "@/lib/memory-session-order";
import { memoryPackSessionHref } from "@/lib/memory-session-path";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { Route } from "@/routes/memory_.$packId.practice";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function MemoryPackPracticePage() {
  const { packId } = Route.useParams();
  const { return: returnTo, refresh } = Route.useSearch();

  return (
    <MemoryPackSessionPage
      kind="practice"
      packId={packId as Id<"packs">}
      returnTo={returnTo}
      refresh={refresh}
    />
  );
}

export function MemoryPackSessionPage({
  kind,
  packId: typedPackId,
  returnTo,
  refresh = false,
}: {
  kind: MemorySessionKind;
  packId: Id<"packs">;
  /** Where Done and Back go; else the pack page. */
  returnTo?: string;
  /** A passage's ••• or summary Refresh (R39, R50, R51). */
  refresh?: boolean;
}) {
  const now = useLiveNow();
  const packHref = `/memory/${encodeURIComponent(typedPackId)}`;
  const exit = useMemoryExit(returnTo, packHref);
  const onExit = exit.go;
  const backLabel = exit.label;
  const refreshExit = usePassageRefreshExit(exit, typedPackId);
  // Back from a Review's summary Refresh: the same summary, read once at mount.
  const saved = useLocation({
    select: (location) => location.state.sessionSummary,
  });
  const [restoredSummary] = useState(() =>
    kind === "review" &&
    saved?.kind === "passage" &&
    saved.packId === typedPackId
      ? saved
      : undefined,
  );

  const pack = useQuery(api.packs.get, { id: typedPackId });
  // A held miss left by a reload or closed tab counts first.
  const leftoversReady = useLeftoverHeldAttemptsReady();
  const members = useFrozenQuery(
    api.packs.resolveMembers,
    leftoversReady ? { id: typedPackId, now } : "skip",
  );
  const passage = useLastLoaded(
    useQuery(
      api.passageMemory.getForPack,
      leftoversReady
        ? {
            packId: typedPackId,
            now,
            tzOffsetMinutes: new Date(now).getTimezoneOffset(),
            timeZone: getViewerTimeZone(),
          }
        : "skip",
    ),
    typedPackId,
  );

  const sessionVerses = useMemo<PracticeVerse[]>(() => {
    if (members === undefined) return [];
    if (kind === "learning") return packLearningSessionVerses(members, now);
    if (kind === "review") return packReviewSessionVerses(members);
    return sortSessionVerses(
      members
        .map((m) =>
          toPracticeVerse({
            verseRefId: m.verseRefId,
            book: m.book,
            chapter: m.chapter,
            startVerse: m.startVerse,
            endVerse: m.endVerse,
            learnStage: m.learnStage,
            stageReps: m.stageReps ?? 0,
            status: m.status,
            dueAt: m.dueAt,
            lastReviewedAt: m.lastReviewedAt,
            ease: m.ease,
            intervalDays: m.intervalDays,
            consecutiveCorrect: m.consecutiveCorrect,
            lapses: m.lapses,
            earlyReviewApplied: m.earlyReviewApplied,
          }),
        )
        .filter((verse) => isMemorySessionCandidate(verse, kind, now)),
    );
  }, [members, kind, now]);
  const isLearning = kind === "learning";
  const hasMemorized = (members ?? []).some((member) =>
    isReviewPhase(member.status),
  );

  if (pack === undefined || passage === undefined) {
    return <SessionLoading />;
  }

  if (pack === null) {
    return (
      <div className="flex h-full items-center justify-center bg-background px-6">
        <div className="max-w-sm space-y-3 text-center">
          <SearchX
            aria-hidden
            className="mx-auto h-8 w-8 text-muted-foreground/70"
          />
          <h1 className="text-base font-semibold tracking-tight">
            Pack not found
          </h1>
          <p className="text-sm text-muted-foreground">
            This pack may have been deleted, or the link points at a pack that
            isn&apos;t yours.
          </p>
          <Link
            to="/memory"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Today
          </Link>
        </div>
      </div>
    );
  }

  const reviewHref = memoryPackSessionHref("review", typedPackId);
  const reviewWithReturn = returnTo
    ? withReturn(reviewHref, returnTo)
    : reviewHref;

  if (passage) {
    const session = (
      <PassageSession
        packId={typedPackId}
        view={passage}
        packName={pack.name}
        onExit={refresh ? refreshExit.go : onExit}
        onDoneForToday={
          isLearning
            ? () => {
                dismissLearnPackForToday(typedPackId, learnDismissDayKey(now));
                onExit();
              }
            : undefined
        }
        backLabel={refresh ? refreshExit.label : backLabel}
        exitHref={exit.href}
        endsAfterReview={kind === "review"}
        refresh={
          refresh ? (kind === "review" ? "review" : "practice") : undefined
        }
        restoredSummary={restoredSummary}
      />
    );
    if (kind !== "practice") return session;
    return (
      <PassagePractice
        due={
          passage.status !== "building" &&
          isReviewSessionCandidate(
            { status: passage.status, dueAt: passage.dueAt },
            now,
          )
        }
        dueState={
          <PracticeEmptyState
            scopeLabel={pack.name}
            dueInReview={{ count: 1, reviewHref: reviewWithReturn }}
            onExit={refresh ? refreshExit.go : onExit}
            backLabel={refresh ? refreshExit.label : backLabel}
            exitHref={exit.href}
          />
        }
      >
        {session}
      </PassagePractice>
    );
  }

  if (members === undefined) {
    return <SessionLoading />;
  }

  const dueInReview: DueInReview = {
    count: members.filter((member) => isReviewSessionCandidate(member, now))
      .length,
    reviewHref: reviewWithReturn,
  };

  return (
    <MemorySessionRunner
      kind={kind}
      verses={sessionVerses}
      dueInReview={kind === "practice" ? dueInReview : undefined}
      scopeLabel={pack.name}
      backLabel={backLabel}
      exitHref={exit.href}
      returnTo={returnTo}
      hasMemorized={kind !== "review" && hasMemorized}
      onExit={onExit}
      emptyState={
        kind === "review" ? (
          <ReviewCaughtUp backLabel={backLabel} onExit={onExit} />
        ) : kind === "practice" && dueInReview.count > 0 ? (
          <PracticeEmptyState
            dueInReview={dueInReview}
            onExit={onExit}
            backLabel={backLabel}
            exitHref={exit.href}
          />
        ) : (
          <NothingToDo kind={kind} backLabel={backLabel} onExit={onExit} />
        )
      }
    />
  );
}

/**
 * Practice on a passage, unless it is due: then it is left to Review. Decided
 * once, when it opens, so a passage that comes due mid-session stays open.
 */
function PassagePractice({
  due,
  dueState,
  children,
}: {
  due: boolean;
  dueState: ReactNode;
  children: ReactNode;
}): ReactNode {
  const [openedDue] = useState(due);
  return openedDue ? dueState : children;
}

function NothingToDo({
  kind,
  backLabel,
  onExit,
}: {
  kind: "learning" | "practice";
  backLabel: string;
  onExit: () => void;
}): ReactNode {
  const isLearning = kind === "learning";
  return (
    <div className="flex h-full items-center justify-center bg-background px-6">
      <div className="max-w-sm space-y-3 text-center">
        <h1 className="text-base font-semibold tracking-tight">
          {isLearning ? "Nothing to learn right now" : "Nothing to practice"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isLearning
            ? "None of this pack's verses are ready for their next step yet."
            : "Practice opens once you've memorized a verse in this pack."}
        </p>
        <button
          type="button"
          onClick={onExit}
          className="inline-flex text-sm font-medium text-primary hover:underline"
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}

function ReviewCaughtUp({
  backLabel,
  onExit,
}: {
  backLabel: string;
  onExit: () => void;
}): ReactNode {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
        <Sparkles className="h-6 w-6 text-primary" aria-hidden />
      </div>
      <div className="max-w-sm space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">All caught up</h1>
        <p className="text-sm text-muted-foreground">
          No verses in this pack are due for review right now.
        </p>
      </div>
      <Button variant="outline" onClick={onExit}>
        {backLabel}
      </Button>
    </div>
  );
}
