import { useCallback, useEffect, useState, type MouseEvent } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Brain, NotebookPen } from "lucide-react";
import { useQuery } from "convex/react";

import { api } from "../../../convex/_generated/api";
import { useApplyLeftoverHeldAttempts } from "@/hooks/use-apply-leftover-held-attempts";
import { useDueBadgeSessionDelta } from "@/hooks/use-due-badge-session";
import { useEnsureInMemoryBackfill } from "@/hooks/use-ensure-in-memory-backfill";
import { useLearnPacksDismissedToday } from "@/hooks/use-learn-packs-dismissed-today";
import { useLiveNow } from "@/hooks/use-live-now";
import { resetDueBadgeSession } from "@/lib/due-badge-session";
import { cn } from "@/lib/utils";
import { logInteraction } from "@/lib/dev-log";
import { formatCommandOrControlShortcut } from "@/lib/keyboard-shortcuts";
import {
  rememberModeLocation,
  resolveModeHref,
  readModeLastLocations,
  modeNavigateTargetFromHref,
  type AppMode,
} from "@/lib/mode-last-location";
import { isMemorySessionPath } from "@/lib/memory-session-path";
import { shouldHideModeDock } from "@/lib/mode-dock-hidden-path";
import { useTabs } from "@/lib/use-tabs";

function shouldHandleSpaClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  );
}

/**
 * The Mode Dock: a floating bottom-center pill that switches between Notes and
 * Memory, with a due-count badge on Memory. It's `position: fixed` so it never
 * affects layout flow, and it stays visible wherever it is shown.
 *
 * Dock switches restore the last href visited inside that mode (pack, review,
 * passage with search) instead of always jumping to the mode's home.
 */
export function ModeDock() {
  const location = useLocation();
  const navigate = useNavigate();
  const { backPassageId } = useTabs();

  // Shared session clock (same snapshot as the Memory dashboard). Completing a
  // review or learn still updates the count (same args, reactive data). The
  // clock catches up on a new local day so overnight locks can expire.
  const now = useLiveNow();
  useEnsureInMemoryBackfill(now);
  useApplyLeftoverHeldAttempts();
  const dismissedPackIds = useLearnPacksDismissedToday(now);
  const sessionDelta = useDueBadgeSessionDelta();
  const skipDueCount = isMemorySessionPath(location.pathname);
  const dueCountResult = useQuery(
    api.verseMemory.dueCount,
    skipDueCount
      ? "skip"
      : {
          now,
          tzOffsetMinutes: new Date(now).getTimezoneOffset(),
          dismissedPackIds,
        },
  );
  // Keep the last loaded count so a reconnect or loading gap after a long-lived
  // tab doesn't blank the badge (which looks like the number "disappeared").
  const [dueCount, setDueCount] = useState<number | undefined>(undefined);
  if (typeof dueCountResult === "number" && dueCountResult !== dueCount) {
    setDueCount(dueCountResult);
  }
  const liveDueCountLoaded =
    !skipDueCount && typeof dueCountResult === "number";
  if (liveDueCountLoaded) {
    resetDueBadgeSession();
  }
  // The held count predates the session, so it needs the session's changes
  // until the live count has loaded again.
  const shownDueCount =
    typeof dueCount === "number"
      ? liveDueCountLoaded
        ? dueCount
        : Math.max(0, dueCount + sessionDelta)
      : undefined;

  const isNotesRoute = location.pathname.startsWith("/passage");
  const isMemoryRoute = location.pathname.startsWith("/memory");

  const [lastLocations, setLastLocations] = useState(readModeLastLocations);
  // Derive during render when the route changes so dock hrefs update before
  // paint. Session storage is written inside `rememberModeLocation`.
  const nextLocations = rememberModeLocation(
    location.pathname,
    location.href,
    lastLocations,
  );
  if (nextLocations) {
    setLastLocations(nextLocations);
  }
  const storedLocations = nextLocations ?? lastLocations;

  const notesHref = resolveModeHref(
    "notes",
    storedLocations,
    `/passage/${backPassageId}`,
  );
  const memoryHref = resolveModeHref("memory", storedLocations);

  const hideForRoute = shouldHideModeDock(location.pathname);
  const dockEnabled = !hideForRoute;

  const goToMode = useCallback(
    (mode: AppMode, trigger: string) => {
      const href = mode === "notes" ? notesHref : memoryHref;
      logInteraction("mode-dock", `${mode}-opened`, { trigger });
      const target = modeNavigateTargetFromHref(href);
      if (target) {
        void navigate(target);
        return;
      }
      void navigate({ href });
    },
    [navigate, notesHref, memoryHref],
  );

  useEffect(() => {
    if (!dockEnabled) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      if (event.key.toLowerCase() !== "j") return;

      event.preventDefault();
      goToMode(isMemoryRoute ? "notes" : "memory", "keyboard");
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [dockEnabled, isMemoryRoute, goToMode]);

  if (!dockEnabled) {
    return null;
  }

  const toggleShortcutLabel = formatCommandOrControlShortcut("J");
  const showBadge = typeof shownDueCount === "number" && shownDueCount > 0;
  const badgeLabel = showBadge
    ? `${shownDueCount} ${shownDueCount === 1 ? "verse" : "verses"} due today`
    : undefined;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center">
      <nav
        aria-label="Mode"
        className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-card/95 p-1 shadow-lg backdrop-blur"
      >
        <a
          href={notesHref}
          title={`Notes (${toggleShortcutLabel} cycles)`}
          aria-label="Notes"
          aria-current={isNotesRoute ? "page" : undefined}
          onClick={(event) => {
            if (!shouldHandleSpaClick(event)) return;
            event.preventDefault();
            goToMode("notes", "click");
          }}
          className={segmentClassName(isNotesRoute)}
        >
          <NotebookPen className="h-4 w-4" />
          <span>Notes</span>
        </a>
        <a
          href={memoryHref}
          title={`Memory (${toggleShortcutLabel} cycles)`}
          aria-label="Memory"
          aria-current={isMemoryRoute ? "page" : undefined}
          onClick={(event) => {
            if (!shouldHandleSpaClick(event)) return;
            event.preventDefault();
            goToMode("memory", "click");
          }}
          className={segmentClassName(isMemoryRoute)}
        >
          <Brain className="h-4 w-4" />
          <span>Memory</span>
          {showBadge ? (
            <span
              aria-label={badgeLabel}
              className={cn(
                "ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums",
                isMemoryRoute
                  ? "bg-primary-foreground text-primary"
                  : "bg-primary text-primary-foreground",
              )}
            >
              {shownDueCount}
            </span>
          ) : null}
        </a>
      </nav>
    </div>
  );
}

function segmentClassName(active: boolean): string {
  return cn(
    "relative inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card",
    active
      ? "bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-muted hover:text-foreground",
  );
}
