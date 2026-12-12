import { useSyncExternalStore } from "react";

import {
  getDueBadgeSessionDelta,
  subscribeDueBadgeSession,
} from "@/lib/due-badge-session";

/** Net badge change vs the held dueCount this paused session. */
export function useDueBadgeSessionDelta(): number {
  return useSyncExternalStore(
    subscribeDueBadgeSession,
    getDueBadgeSessionDelta,
    getDueBadgeSessionDelta,
  );
}
