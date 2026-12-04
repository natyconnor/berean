import { useMemo, useState } from "react";
import { Loader2, Clock3 } from "lucide-react";

import { api } from "../../../convex/_generated/api";
import { MemorySessionRunner } from "@/components/memory/practice/memory-session-runner";
import type { PracticeVerse } from "@/components/memory/practice/practice-board";
import { ReviewEmptyState } from "@/components/memory/session-empty-states";
import { dueQueueEntryToPracticeVerse } from "@/components/memory/to-practice-verse";
import { Button } from "@/components/ui/button";
import { useLeftoverHeldAttemptsReady } from "@/hooks/use-apply-leftover-held-attempts";
import { useFrozenQuery } from "@/hooks/use-frozen-query";
import { useLiveNow } from "@/hooks/use-live-now";
import { useMemoryExit } from "@/hooks/use-memory-back";
import { refreshReturnState } from "@/components/memory/use-start-verse-refresh";
import { hasReviewVerseScope } from "@/lib/memory-review-search";
import { remainingDueAfterQueue } from "@/lib/memory-session";
import { sortSessionVerses } from "@/lib/memory-session-order";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import { Route } from "@/routes/memory/review";

function dueRowToPracticeVerse(
  row: Parameters<typeof dueQueueEntryToPracticeVerse>[0],
): PracticeVerse {
  return dueQueueEntryToPracticeVerse(row);
}

function MemoryReviewSessionPage({
  verses,
  scopeLabel,
  remainingDue,
  now,
  onExit,
  backLabel,
  exitHref,
  returnTo,
  onContinueSession,
  refresh,
}: {
  verses: ReadonlyArray<PracticeVerse>;
  scopeLabel: string;
  remainingDue: number;
  now: number;
  onExit: () => void;
  backLabel: string;
  exitHref: string;
  returnTo?: string;
  onContinueSession?: () => void;
  refresh?: boolean;
}) {
  return (
    <MemorySessionRunner
      kind="review"
      refresh={refresh}
      verses={verses}
      scopeLabel={scopeLabel}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exitHref}
      returnTo={returnTo}
      remainingDue={remainingDue}
      onContinueSession={onContinueSession}
      emptyState={
        <ReviewEmptyState
          now={now}
          onExit={onExit}
          backLabel={backLabel}
          exitHref={exitHref}
        />
      }
    />
  );
}

export function MemoryReviewPage() {
  const search = Route.useSearch();
  const returnTo = search.return;
  const exit = useMemoryExit(returnTo);
  const backLabel = exit.label;
  const exitHref = exit.href;
  const now = useLiveNow();
  const leftoversReady = useLeftoverHeldAttemptsReady();
  const hasScope = hasReviewVerseScope(search);
  const refresh = hasScope && search.refresh === true;
  const onExit = refresh
    ? () => exit.goWith(refreshReturnState(search))
    : exit.go;
  const [queueEpoch, setQueueEpoch] = useState(0);
  const [drainedDue, setDrainedDue] = useState(0);

  const scopedDue = useFrozenQuery(
    api.verseMemory.dueForVerse,
    hasScope && leftoversReady
      ? {
          now,
          book: search.book,
          chapter: search.chapter,
          startVerse: search.startVerse,
          endVerse: search.endVerse,
        }
      : "skip",
  );
  const globalDue = useFrozenQuery(
    api.verseMemory.dueQueue,
    hasScope || !leftoversReady ? "skip" : { now, generation: queueEpoch },
    queueEpoch,
  );
  const globalStats = useFrozenQuery(
    api.verseMemory.memoryStats,
    hasScope || !leftoversReady
      ? "skip"
      : { now, tzOffsetMinutes: new Date(now).getTimezoneOffset() },
  );

  const globalVerses = useMemo(
    () => sortSessionVerses((globalDue ?? []).map(dueRowToPracticeVerse)),
    [globalDue],
  );
  const remainingDue = hasScope
    ? 0
    : remainingDueAfterQueue(
        (globalStats?.due ?? 0) - drainedDue,
        globalVerses.length,
      );

  if (!hasScope) {
    if (globalDue === undefined || globalStats === undefined) {
      return (
        <div className="flex h-full items-center justify-center bg-background">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      );
    }

    return (
      <MemoryReviewSessionPage
        key={`review-${queueEpoch}`}
        verses={globalVerses}
        scopeLabel="All due today"
        remainingDue={remainingDue}
        now={now}
        onExit={onExit}
        backLabel={backLabel}
        exitHref={exitHref}
        returnTo={returnTo}
        onContinueSession={() => {
          setDrainedDue((value) => value + globalVerses.length);
          setQueueEpoch((value) => value + 1);
        }}
      />
    );
  }

  if (scopedDue === undefined) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (scopedDue === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Clock3 className="h-6 w-6 text-muted-foreground" aria-hidden />
        </div>
        <div className="max-w-sm space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">
            Not ready to review
          </h1>
          <p className="text-sm text-muted-foreground">
            You haven&apos;t memorized {formatVerseRef(search)} yet. Once you
            have, you can review it here anytime.
          </p>
        </div>
        <Button variant="outline" onClick={onExit}>
          {backLabel}
        </Button>
      </div>
    );
  }

  return (
    <MemoryReviewSessionPage
      verses={[dueRowToPracticeVerse(scopedDue)]}
      scopeLabel={formatVerseRef(search)}
      remainingDue={0}
      now={now}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exitHref}
      returnTo={returnTo}
      refresh={refresh}
    />
  );
}
