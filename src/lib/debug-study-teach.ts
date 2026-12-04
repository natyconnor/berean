/**
 * Optional diagnostics for Teach / study deck (dev log overlay).
 *
 * Enable (pick one):
 *   localStorage.setItem("berean:debugStudyTeach", "1")
 *   then reload.
 *
 * Or open the app with ?debugStudyTeach=1 (persists the flag in localStorage).
 *
 * Disable:
 *   localStorage.removeItem("berean:debugStudyTeach")
 */

import { debugFlagEnabled } from "@/lib/browser-storage";

const STORAGE_KEY = "berean:debugStudyTeach";

export function studyTeachDebugEnabled(): boolean {
  return debugFlagEnabled("debugStudyTeach", STORAGE_KEY);
}
