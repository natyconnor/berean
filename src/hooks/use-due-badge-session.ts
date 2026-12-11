import { useSyncExternalStore } from "react";

import {
  getDueBadgeReleasedCount,
  subscribeDueBadgeSession,
} from "@/lib/due-badge-session";

/** How many unique items have left the badge this paused session. */
export function useDueBadgeSessionReleasedCount(): number {
  return useSyncExternalStore(
    subscribeDueBadgeSession,
    getDueBadgeReleasedCount,
    getDueBadgeReleasedCount,
  );
}
