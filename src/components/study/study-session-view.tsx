import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, GraduationCap, SearchX } from "lucide-react";
import { useQuery } from "convex-helpers/react/cache";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatScopeSummary } from "./study-scope-summary";
import { sortByVerseRef } from "../../../shared/compare-verse-refs";
import { countDistinctTeachPassageRefs } from "./study-card-model";
import {
  buildActivityOptions,
  type SessionView,
} from "./study-activity-options";
import { StudySessionOverview } from "./study-session-overview";
import { StudySessionActivityView } from "./study-session-activity-view";

interface StudySessionViewProps {
  sessionId: string;
}

const DEFAULT_VIEW: SessionView = "overview";

function normalizeSessionView(
  value: string | undefined,
): SessionView | undefined {
  if (!value) return undefined;
  // Backwards-compatible: sessions persisted before the rename used "explain".
  if (value === "teach" || value === "explain") return "teach";
  if (value === "overview") return "overview";
  // Legacy verse-memory views ("verse-memory" / "mixed-review") are no longer a
  // Study activity, so they fall back to the overview.
  return undefined;
}

export function StudySessionView({ sessionId }: StudySessionViewProps) {
  const session = useQuery(api.studySessions.get, { id: sessionId });
  const resolved = useQuery(api.studySessions.resolveScope, { id: sessionId });
  const touchSession = useMutation(api.studySessions.touch);

  const hasTouched = useRef(false);
  useEffect(() => {
    if (session && !hasTouched.current) {
      hasTouched.current = true;
      void touchSession({ id: sessionId as Id<"studySessions"> });
    }
  }, [session, sessionId, touchSession]);

  const [view, setView] = useState<SessionView>(DEFAULT_VIEW);
  const [didInitFromSession, setDidInitFromSession] = useState(false);

  // When the session first loads, adopt its persisted lastView once. We use a
  // render-time conditional setState (the React-recommended pattern for
  // resetting state from props) instead of an effect to avoid cascading
  // renders.
  if (session && !didInitFromSession) {
    setDidInitFromSession(true);
    const normalized = normalizeSessionView(session.lastView);
    if (normalized) {
      setView(normalized);
    }
  }

  const savedVerses = useMemo(
    () => sortByVerseRef(resolved?.savedVerses ?? []),
    [resolved],
  );
  const notes = useMemo(() => resolved?.notes ?? [], [resolved]);
  const teachPassagesCount = useMemo(() => {
    if (resolved?.teachPassagesCount !== undefined) {
      return resolved.teachPassagesCount;
    }
    return countDistinctTeachPassageRefs(notes);
  }, [resolved, notes]);

  const activityOptions = useMemo(
    () =>
      buildActivityOptions({
        notesCount: notes.length,
        teachPassagesCount,
      }),
    [notes.length, teachPassagesCount],
  );
  const teachOption = activityOptions.find((o) => o.view === "teach");
  const teachAvailable = teachOption?.available ?? false;
  const teachDisabledReason = teachOption?.disabledReason;

  function handleViewChange(next: SessionView) {
    setView(next);
    void touchSession({
      id: sessionId as Id<"studySessions">,
      lastView: next,
    });
  }

  // `useQuery` returns undefined while the query is loading and null when the
  // query resolves to "no access / not found" (invalid id, deleted session, or
  // another user's session). We distinguish them so a bad id shows a real
  // not-found state instead of an indefinite loading spinner.
  if (session === undefined) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <p className="text-sm text-muted-foreground">Loading session…</p>
      </div>
    );
  }

  if (session === null) {
    return (
      <div className="flex h-full items-center justify-center bg-background px-6">
        <div className="max-w-sm space-y-3 text-center">
          <SearchX
            aria-hidden
            className="mx-auto h-8 w-8 text-muted-foreground/70"
          />
          <h1 className="text-base font-semibold tracking-tight">
            Study session not found
          </h1>
          <p className="text-sm text-muted-foreground">
            This session may have been deleted, or the link is pointing at a
            session that isn&apos;t yours.
          </p>
          <Link
            to="/study"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to study sessions
          </Link>
        </div>
      </div>
    );
  }

  const summaryText = session.name || formatScopeSummary(session.scope);

  const teachButton = (
    <Button
      type="button"
      size="sm"
      disabled={!teachAvailable}
      onClick={() => handleViewChange("teach")}
    >
      <GraduationCap className="h-4 w-4 mr-1.5" />
      Teach
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="shrink-0 border-b px-5 py-3">
        <Link
          to="/study"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to study sessions
        </Link>
        <h1 className="text-lg font-semibold tracking-tight">{summaryText}</h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          {resolved === undefined ? (
            "Loading…"
          ) : (
            <>
              {notes.length} note{notes.length !== 1 ? "s" : ""},{" "}
              {savedVerses.length} hearted verse
              {savedVerses.length !== 1 ? "s" : ""}, {teachPassagesCount}{" "}
              passage
              {teachPassagesCount !== 1 ? "s" : ""}
            </>
          )}
        </p>
      </header>

      <ScrollArea className="flex-1 min-h-0">
        <div className="max-w-6xl mx-auto px-5 pt-6 pb-24">
          {view === "teach" ? (
            <div className="mx-auto w-full max-w-5xl space-y-4">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground"
                onClick={() => handleViewChange("overview")}
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                Back to overview
              </Button>
              {/* With no notes yet, it would say there are no cards. */}
              {resolved !== undefined && (
                <StudySessionActivityView
                  key={view}
                  notes={notes}
                  scopeLabel={formatScopeSummary(session.scope)}
                />
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex justify-end">
                {teachAvailable || !teachDisabledReason ? (
                  teachButton
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span>{teachButton}</span>
                    </TooltipTrigger>
                    <TooltipContent>{teachDisabledReason}</TooltipContent>
                  </Tooltip>
                )}
              </div>
              <StudySessionOverview
                savedVerses={savedVerses}
                notes={notes}
                teachPassagesCount={teachPassagesCount}
                isResolved={resolved !== undefined}
              />
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
