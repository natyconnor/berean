import { useMemo } from "react";
import { Loader2 } from "lucide-react";

import { MemorySessionRunner } from "@/components/memory/practice/memory-session-runner";
import type { PracticeVerse } from "@/components/memory/practice/practice-board";
import {
  LearnEmptyState,
  PracticeEmptyState,
} from "@/components/memory/session-empty-states";
import { toPracticeVerse } from "@/components/memory/to-practice-verse";
import { useLeftoverHeldAttemptsReady } from "@/hooks/use-apply-leftover-held-attempts";
import { useFrozenQuery } from "@/hooks/use-frozen-query";
import { useLiveNow } from "@/hooks/use-live-now";
import { useMemoryExit } from "@/hooks/use-memory-back";
import {
  refreshReturnState,
  useSummaryRefreshExit,
} from "@/components/memory/use-start-verse-refresh";
import {
  hasMemoryVerseScope,
  type MemoryVerseSearch,
} from "@/lib/memory-verse-search";
import { withReturn } from "@/lib/memory-return";
import {
  hasMemorizedVerses,
  isMemorySessionCandidate,
  isReviewSessionCandidate,
  offersPracticeMore,
  type DueInReview,
  type MemorySessionKind,
} from "@/lib/memory-session";
import { sortSessionVerses } from "@/lib/memory-session-order";
import { memoryVerseSessionHref } from "@/lib/memory-session-path";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import { Route } from "@/routes/memory/practice";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function MemoryPracticePage() {
  const search = Route.useSearch();

  return <MemoryAllSessionPage kind="practice" search={search} />;
}

export function MemoryAllSessionPage({
  kind,
  search,
}: {
  kind: MemorySessionKind;
  search: MemoryVerseSearch;
}) {
  const returnTo = search.return;
  const exit = useMemoryExit(returnTo);
  const scoped = hasMemoryVerseScope(search);
  const refresh = scoped && search.refresh === true;
  const summaryExit = useSummaryRefreshExit();
  const toSummary = refresh ? summaryExit : null;
  const onExit = toSummary
    ? toSummary.go
    : refresh
      ? () => exit.goWith(refreshReturnState(search))
      : exit.go;
  const backLabel = toSummary ? toSummary.label : exit.label;
  // A held miss left by a reload or closed tab counts first.
  const leftoversReady = useLeftoverHeldAttemptsReady();
  const library = useFrozenQuery(
    api.verseMemory.listInMemory,
    scoped || !leftoversReady ? "skip" : {},
  );
  const scopedVerse = useFrozenQuery(
    api.verseMemory.getInMemory,
    scoped && leftoversReady
      ? {
          book: search.book,
          chapter: search.chapter,
          startVerse: search.startVerse,
          endVerse: search.endVerse,
        }
      : "skip",
  );
  const inMemory = useMemo(() => {
    if (!scoped) return library;
    if (scopedVerse === undefined) return undefined;
    return scopedVerse ? [scopedVerse] : [];
  }, [scoped, library, scopedVerse]);
  const now = useLiveNow();
  const stats = useFrozenQuery(
    api.verseMemory.memoryStats,
    kind === "learning"
      ? { now, tzOffsetMinutes: new Date(now).getTimezoneOffset() }
      : "skip",
  );
  const hasMemorized = hasMemorizedVerses(stats);

  const verses = useMemo(
    () => scopeMemorySessionVerses(inMemory, search, kind, now),
    [inMemory, search, kind, now],
  );
  const scopeLabel = hasMemoryVerseScope(search)
    ? formatVerseRef(search)
    : kind === "learning"
      ? "Today's learning"
      : "All learned verses";

  if (inMemory === undefined) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const reviewHref = hasMemoryVerseScope(search)
    ? memoryVerseSessionHref("review", search)
    : "/memory/review";
  const dueInReview: DueInReview = {
    count: inMemory.filter((verse) =>
      isReviewSessionCandidate(verse.memory, now),
    ).length,
    reviewHref: returnTo ? withReturn(reviewHref, returnTo) : reviewHref,
  };

  return (
    <MemorySessionRunner
      kind={kind}
      verses={verses}
      dueInReview={kind === "practice" ? dueInReview : undefined}
      scopeLabel={scopeLabel}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exit.href}
      returnTo={returnTo}
      hasMemorized={hasMemorized}
      refresh={refresh}
      emptyState={
        kind === "learning" ? (
          <LearnEmptyState
            verses={inMemory.map((verse) => verse.memory)}
            now={now}
            onExit={onExit}
            backLabel={backLabel}
            exitHref={exit.href}
          />
        ) : (
          <PracticeEmptyState
            scopeLabel={scoped ? scopeLabel : undefined}
            dueInReview={dueInReview}
            onExit={onExit}
            backLabel={backLabel}
            exitHref={exit.href}
          />
        )
      }
    />
  );
}

function scopeMemorySessionVerses(
  inMemory:
    | ReadonlyArray<{
        verseRefId: Id<"verseRefs">;
        book: string;
        chapter: number;
        startVerse: number;
        endVerse: number;
        memory?: {
          learnStage?: number;
          stageReps?: number;
          status?: PracticeVerse["status"];
          dueAt?: number;
          lastReviewedAt?: number;
          ease?: number;
          intervalDays?: number;
          consecutiveCorrect?: number;
          lapses?: number;
          earlyReviewApplied?: boolean;
        } | null;
      }>
    | undefined,
  search: MemoryVerseSearch,
  kind: MemorySessionKind,
  now: number,
): PracticeVerse[] {
  if (inMemory === undefined) return [];

  const scoped = hasMemoryVerseScope(search);
  const verses = inMemory.flatMap((verse) => {
    if (
      scoped &&
      !(
        verse.book === search.book &&
        verse.chapter === search.chapter &&
        verse.startVerse === search.startVerse &&
        verse.endVerse === search.endVerse
      )
    ) {
      return [];
    }

    const candidate = {
      status: verse.memory?.status,
      dueAt: verse.memory?.dueAt,
      lastReviewedAt: verse.memory?.lastReviewedAt,
    };
    // One verse's Practice also opens Practice more on a locked Learning verse.
    const practiceMore =
      kind === "practice" && scoped && offersPracticeMore(candidate, now);
    if (
      !practiceMore &&
      !isMemorySessionCandidate(candidate, kind, now, scoped)
    ) {
      return [];
    }

    return [
      toPracticeVerse({
        verseRefId: verse.verseRefId,
        book: verse.book,
        chapter: verse.chapter,
        startVerse: verse.startVerse,
        endVerse: verse.endVerse,
        learnStage: verse.memory?.learnStage ?? 0,
        stageReps: verse.memory?.stageReps ?? 0,
        status: verse.memory?.status ?? "new",
        dueAt: verse.memory?.dueAt,
        lastReviewedAt: verse.memory?.lastReviewedAt,
        ease: verse.memory?.ease,
        intervalDays: verse.memory?.intervalDays,
        consecutiveCorrect: verse.memory?.consecutiveCorrect,
        lapses: verse.memory?.lapses,
        earlyReviewApplied: verse.memory?.earlyReviewApplied,
      }),
    ];
  });
  return sortSessionVerses(verses);
}
