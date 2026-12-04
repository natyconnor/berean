import { useEffect, useState } from "react";

import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";
import { carriedOverSessionNotice } from "@/lib/carried-over-copy";
import type { PassagePiece } from "@/lib/passage-pieces";

/**
 * Passages that have shown their carried-over notice on this device. It
 * shows through the first session that has one, then not again, so a
 * learner who never dismisses it isn't told twice.
 */
export const CARRIED_OVER_SEEN_KEY_PREFIX = "berean:carried-over-seen:";

function seenKey(passageId: string): string {
  return `${CARRIED_OVER_SEEN_KEY_PREFIX}${passageId}`;
}

function hasSeen(passageId: string): boolean {
  return readStorageItem("local", seenKey(passageId)) === "1";
}

/** If storage is blocked, the notice may show again next time. */
function markSeen(passageId: string): void {
  writeStorageItem("local", seenKey(passageId), "1");
}

/**
 * The building session's one-line note about pieces a passage kept from
 * verses memorized on their own (see `carriedOverSessionNotice`), or `null`.
 * Decided once when the session opens; dismissing hides it for the rest.
 */
export function useCarriedOverNotice(
  passageId: string,
  pieces: readonly PassagePiece[],
  building: boolean,
): { notice: string | null; dismiss: () => void } {
  const [open, setOpen] = useState(
    () =>
      building &&
      carriedOverSessionNotice(pieces) !== null &&
      !hasSeen(passageId),
  );

  useEffect(() => {
    if (open) markSeen(passageId);
  }, [open, passageId]);

  const notice = open && building ? carriedOverSessionNotice(pieces) : null;
  return { notice, dismiss: () => setOpen(false) };
}
