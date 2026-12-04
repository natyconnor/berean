/**
 * Dev-only: logs verse-list presence (first-open vs in-place retarget vs close)
 * to the app logger overlay.
 *
 * Enable (pick one):
 *   localStorage.setItem("berean:debugPassagePresence", "1")
 *   then reload.
 *
 * Or open the app with ?debugPassagePresence=1 (persists the flag in localStorage).
 *
 * Disable:
 *   localStorage.removeItem("berean:debugPassagePresence")
 */

import { debugFlagEnabled } from "@/lib/browser-storage";
import { devLog } from "@/lib/dev-log";

const STORAGE_KEY = "berean:debugPassagePresence";

export function passagePresenceDebugEnabled(): boolean {
  if (!import.meta.env.DEV) return false;
  return debugFlagEnabled("debugPassagePresence", STORAGE_KEY);
}

export function logPassagePresence(details: Record<string, unknown>): void {
  if (!passagePresenceDebugEnabled()) return;
  devLog.debug("passage-presence", details);
}
