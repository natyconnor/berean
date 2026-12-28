import { useMemo, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { ArrowLeft, Loader2, SearchX, Sparkles } from "lucide-react";

import { packReviewSessionVerses } from "@/components/memory/pack-session-verses";
import { PassageSession } from "@/components/memory/passage/passage-session";
import { MemorySessionRunner } from "@/components/memory/practice/memory-session-runner";
import { Button } from "@/components/ui/button";
import { useLiveNow } from "@/hooks/use-live-now";
import { useLeftoverHeldAttemptsReady } from "@/hooks/use-apply-leftover-held-attempts";
import { useFrozenQuery } from "@/hooks/use-frozen-query";
import { useLastLoaded } from "@/hooks/use-last-loaded";
import { useMemoryExit } from "@/hooks/use-memory-back";
import { usePassageRefreshExit } from "@/components/memory/use-start-verse-refresh";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { Route } from "@/routes/memory_.$packId.review";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export function MemoryPackReviewPage() {
  const { packId } = Route.useParams();
  const { return: returnTo, refresh } = Route.useSearch();
  const typedPackId = packId as Id<"packs">;
  const now = useLiveNow();
  const leftoversReady = useLeftoverHeldAttemptsReady();
  const packHref = `/memory/${encodeURIComponent(packId)}`;
  const exit = useMemoryExit(returnTo, packHref);
  const onExit = exit.go;
  const backLabel = exit.label;
  const refreshExit = usePassageRefreshExit(exit, typedPackId);
  // Back from a summary Refresh: the same summary, read once at mount.
  const saved = useLocation({
    select: (location) => location.state.sessionSummary,
  });
  const [restoredSummary] = useState(() =>
    saved?.kind === "passage" && saved.packId === packId ? saved : undefined,
  );

  const pack = useQuery(api.packs.get, { id: typedPackId });
  const members = useFrozenQuery(
    api.packs.resolveMembers,
    leftoversReady ? { id: typedPackId, now } : "skip",
  );
  // A held passage miss left by a reload or closed tab counts first.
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

  const verses = useMemo(
    () => packReviewSessionVerses(members ?? []),
    [members],
  );

  if (pack === undefined || passage === undefined) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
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

  if (passage) {
    return (
      <PassageSession
        packId={typedPackId}
        view={passage}
        packName={pack.name}
        onExit={refresh ? refreshExit.go : onExit}
        backLabel={refresh ? refreshExit.label : backLabel}
        exitHref={exit.href}
        endsAfterReview
        refresh={refresh ? "review" : undefined}
        restoredSummary={restoredSummary}
      />
    );
  }

  if (members === undefined) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <MemorySessionRunner
      kind="review"
      verses={verses}
      scopeLabel={pack.name}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exit.href}
      returnTo={returnTo}
      emptyState={
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            <Sparkles className="h-6 w-6 text-primary" aria-hidden />
          </div>
          <div className="max-w-sm space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">
              All caught up
            </h1>
            <p className="text-sm text-muted-foreground">
              No verses in this pack are due for review right now.
            </p>
          </div>
          <Button variant="outline" onClick={onExit}>
            {backLabel}
          </Button>
        </div>
      }
    />
  );
}
