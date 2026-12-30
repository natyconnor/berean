import type { ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache";
import {
  Clock3,
  Dumbbell,
  Loader2,
  RotateCcw,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

import { api } from "../../../convex/_generated/api";
import { InternalLink } from "@/components/memory/internal-link";
import { Button } from "@/components/ui/button";
import {
  learnEmptyCopy,
  practiceAllDueCopy,
  practiceEmptyCopy,
  reviewEmptyCopy,
  soonestLearningUnlock,
  soonestPassageSession,
  soonestReviewAt,
  type EmptyStateCopy,
  type PassageSession,
} from "@/lib/memory-empty-states";
import type { NextStepSchedule } from "@/lib/memorize-plan";
import type { DueInReview } from "@/lib/memory-session";
import { useTodayModel, type TodayGoal } from "@/hooks/use-today-model";
import { isMemoryHomeHref, MEMORY_HOME } from "@/lib/memory-exit";
import { cn } from "@/lib/utils";
import { getViewerTimeZone } from "@/lib/viewer-timezone";

const ACTION_CLASS = "max-sm:h-11";

interface ExitProps {
  onExit: () => void;
  backLabel: string;
  exitHref: string;
}

function SessionEmptyState({
  icon: Icon,
  muted = false,
  copy,
  children,
}: {
  icon: LucideIcon;
  muted?: boolean;
  copy: EmptyStateCopy;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <div
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-full",
          muted ? "bg-muted" : "bg-primary/10",
        )}
      >
        <Icon
          className={cn(
            "h-6 w-6",
            muted ? "text-muted-foreground" : "text-primary",
          )}
          aria-hidden
        />
      </div>
      <div className="max-w-sm space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">{copy.title}</h1>
        {copy.body ? (
          <p className="text-sm text-muted-foreground">{copy.body}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {children}
      </div>
    </div>
  );
}

/** A spinner that fills the page while a session's queue loads. */
export function SessionLoading() {
  return (
    <div className="flex h-full items-center justify-center bg-background">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  );
}

/**
 * Back to where the session came from. When that is not Memory (the reader,
 * a pack), a link to Memory sits beside it so a finished side trip never
 * strands someone outside the dashboard.
 */
function ExitActions({
  onExit,
  backLabel,
  exitHref,
  memoryLink = true,
}: ExitProps & { memoryLink?: boolean }) {
  return (
    <>
      <Button variant="outline" className={ACTION_CLASS} onClick={onExit}>
        {backLabel}
      </Button>
      {memoryLink && !isMemoryHomeHref(exitHref) ? (
        <Button asChild variant="ghost" className={ACTION_CLASS}>
          <InternalLink href={MEMORY_HOME}>Go to Memory</InternalLink>
        </Button>
      ) : null}
    </>
  );
}

/** Every verse in Memory, and Today's goals, which hold the passages. */
function useInMemorySchedules(
  now: number,
): { verses: NextStepSchedule[]; goals: TodayGoal[] } | undefined {
  const items = useQuery(api.verseMemory.listInMemory, {});
  const today = useTodayModel(now);
  if (!items || !today) return undefined;
  return { verses: items.map((item) => item.memory), goals: today.goals };
}

/** Review with nothing due: when the next review is. */
export function ReviewEmptyState({
  now,
  onExit,
  backLabel,
  exitHref,
}: ExitProps & { now: number }) {
  const schedules = useInMemorySchedules(now);
  if (schedules === undefined) return <SessionLoading />;

  const passages = schedules.goals.flatMap((goal) =>
    goal.kind === "passage" &&
    goal.status !== "building" &&
    goal.nextDueAt !== null
      ? [{ status: goal.status, dueAt: goal.nextDueAt }]
      : [],
  );
  const copy = reviewEmptyCopy(
    soonestReviewAt([...schedules.verses, ...passages], now),
    now,
    getViewerTimeZone(),
  );
  return (
    <SessionEmptyState icon={Sparkles} copy={copy}>
      <ExitActions onExit={onExit} backLabel={backLabel} exitHref={exitHref} />
    </SessionEmptyState>
  );
}

/**
 * Learn with nothing open: what unlocks next among `verses` or `passage`, else
 * start something new.
 */
export function LearnEmptyState({
  verses,
  passage,
  now,
  onExit,
  backLabel,
  exitHref,
}: ExitProps & {
  verses: readonly NextStepSchedule[];
  passage?: PassageSession | null;
  now: number;
}) {
  const copy = learnEmptyCopy(
    soonestLearningUnlock(verses, now),
    now,
    getViewerTimeZone(),
    passage,
  );
  return (
    <SessionEmptyState icon={Clock3} muted copy={copy}>
      {copy.startSomethingNew ? (
        <Button asChild className={ACTION_CLASS}>
          <InternalLink href={MEMORY_HOME}>Start something new</InternalLink>
        </Button>
      ) : null}
      <ExitActions
        onExit={onExit}
        backLabel={backLabel}
        exitHref={exitHref}
        memoryLink={!copy.startSomethingNew}
      />
    </SessionEmptyState>
  );
}

/** {@link LearnEmptyState} over every verse and passage in Memory. */
export function AllLearnEmptyState({
  now,
  onExit,
  backLabel,
  exitHref,
}: ExitProps & { now: number }) {
  const schedules = useInMemorySchedules(now);
  if (schedules === undefined) return <SessionLoading />;
  return (
    <LearnEmptyState
      verses={schedules.verses}
      passage={soonestPassageSession(schedules.goals, now)}
      now={now}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exitHref}
    />
  );
}

/**
 * Practice with nothing to run: everything memorized is due, so it is in
 * Review, or nothing is memorized yet. `scopeLabel` names one verse or passage.
 */
export function PracticeEmptyState({
  scopeLabel,
  dueInReview,
  onExit,
  backLabel,
  exitHref,
}: ExitProps & { scopeLabel?: string; dueInReview: DueInReview }) {
  if (dueInReview.count > 0) {
    return (
      <SessionEmptyState
        icon={RotateCcw}
        copy={practiceAllDueCopy(dueInReview.count, scopeLabel)}
      >
        <Button asChild className={ACTION_CLASS}>
          <InternalLink href={dueInReview.reviewHref}>Review</InternalLink>
        </Button>
        <ExitActions
          onExit={onExit}
          backLabel={backLabel}
          exitHref={exitHref}
          memoryLink={false}
        />
      </SessionEmptyState>
    );
  }
  return (
    <SessionEmptyState
      icon={Dumbbell}
      muted
      copy={practiceEmptyCopy(scopeLabel)}
    >
      <ExitActions onExit={onExit} backLabel={backLabel} exitHref={exitHref} />
    </SessionEmptyState>
  );
}
