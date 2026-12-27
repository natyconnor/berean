/**
 * A due Memorized verse's first unhinted miss, before Continue or a finished
 * refresher. Holding writes none of the counted try: no schedule, heatmap,
 * streak, or summary. The server side is `convex/lib/heldVerseAttempts.ts`.
 */

/** Next-load is the primary fallback. This only catches a held try that never loaded again. */
export const HELD_ATTEMPT_BACKSTOP_MS = 24 * 60 * 60 * 1000;

/** A first unhinted miss on a due Memorized verse, before any counted try today. */
export function isHoldableColdMiss(args: {
  reviewPhase: boolean;
  due: boolean;
  accuracy: number;
  passAccuracy: number;
  refresherOpen: boolean;
  countedToday: boolean;
}): boolean {
  return (
    args.reviewPhase &&
    args.due &&
    !args.refresherOpen &&
    !args.countedToday &&
    args.accuracy < args.passAccuracy
  );
}
