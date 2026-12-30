import { type RefObject, useEffect, useState } from "react";

/**
 * Takes the learner off a board with `go`, once a save in flight and a held
 * miss have settled. Leaving sooner would unmount the board before the run
 * learned what they changed.
 *
 * Call it after the effect that reports the run, so a save that settles in
 * the same render is reported before `go` unmounts the board.
 */
export function useLeaveBoard(
  leaveHeldRef: RefObject<(() => Promise<void>) | undefined>,
  saving: boolean,
): (go: () => void) => void {
  const [leaving, setLeaving] = useState<{
    go: () => void;
    settled: boolean;
  } | null>(null);

  useEffect(() => {
    if (!leaving || saving) return;
    const { go, settled } = leaving;
    if (settled) {
      go();
      return;
    }
    void (async () => {
      await leaveHeldRef.current?.();
      setLeaving({ go, settled: true });
    })();
  }, [leaving, saving, leaveHeldRef]);

  // The first pick wins while its save settles.
  return (go) => setLeaving((current) => current ?? { go, settled: false });
}
