import { type JSX, type ReactNode, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";

import { ReviewSummary } from "@/components/memory/review-summary";
import {
  PracticeBoard,
  type PracticeBoardProps,
} from "@/components/memory/practice/practice-board";
import { PracticeShell } from "@/components/memory/practice/practice-shell";

interface MemorySessionRunnerProps extends PracticeBoardProps {
  /** Shown when the session had nothing to run in the first place. */
  emptyState: ReactNode;
}

/**
 * Freezes a session's verse queue at mount.
 *
 * Both queues are derived from live Convex queries, so a verse drops out the
 * moment its attempt lands — a soft-locked learning verse, or one that just
 * graduated. Rendering straight from that list would tear the board down
 * mid-session and swap the result the learner just earned for the "nothing to
 * do" page. The board tracks its own completion instead, so the caller must
 * only decide whether there was work to begin with.
 *
 * Mount this after the underlying query resolves; an empty queue at mount is
 * treated as an empty session.
 */
export function MemorySessionRunner(
  props: MemorySessionRunnerProps,
): JSX.Element {
  return props.kind === "review" ? (
    <ReviewSessionRunner {...props} />
  ) : (
    <SessionRunner {...props} />
  );
}

/** Review, which a summary Refresh comes back to with its summary as it was. */
function ReviewSessionRunner(props: MemorySessionRunnerProps): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation({
    select: (current) => ({
      href: current.href,
      summary: current.state.sessionSummary,
    }),
  });
  // Read once at mount: the summary this Review entry showed.
  const [restored, setRestored] = useState(() =>
    location.summary?.kind === "review" ? location.summary : undefined,
  );

  if (!restored) return <SessionRunner {...props} />;

  const { scopeLabel, onExit, backLabel, exitHref, returnTo } = props;
  return (
    <PracticeShell
      sessionLabel="Review"
      scopeLabel={scopeLabel}
      onExit={onExit}
      backLabel={backLabel}
      exitHref={exitHref}
    >
      <ReviewSummary
        attempts={restored.attempts}
        averageAccuracy={restored.averageAccuracy}
        remaining={restored.remaining}
        onDone={onExit}
        onContinue={
          restored.canContinue
            ? () => {
                // Today's queue was loaded on the way back: review it.
                setRestored(undefined);
                void navigate({ href: location.href, replace: true });
              }
            : undefined
        }
        doneLabel={restored.doneLabel}
        extraPracticeHref={restored.extraPracticeHref}
        returnTo={returnTo}
      />
    </PracticeShell>
  );
}

function SessionRunner({
  verses,
  dueInReview,
  emptyState,
  ...boardProps
}: MemorySessionRunnerProps): JSX.Element {
  const [sessionVerses] = useState(verses);
  // Frozen with the verses, so one that comes due mid-session isn't counted.
  const [sessionDueInReview] = useState(dueInReview);

  if (sessionVerses.length === 0) return <>{emptyState}</>;

  return (
    <PracticeBoard
      verses={sessionVerses}
      dueInReview={sessionDueInReview}
      {...boardProps}
    />
  );
}
