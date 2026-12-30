/** Wait this long for the page to flush drafts, then close anyway. */
export const DRAFT_FLUSH_TIMEOUT_MS = 2000;

export type HandshakePhase = "idle" | "in-flight" | "released";

export type CloseHandshake = {
  phase: () => HandshakePhase;
  /**
   * Start a flush-then-close. Returns whether the native close should be
   * blocked. After release, returns false so the real close can finish.
   * A second call while a flush is running shares that work.
   */
  hold: (
    flush: () => Promise<void>,
    releaseAndClose: () => void,
    timeoutMs?: number,
  ) => boolean;
};

export function createCloseHandshake(): CloseHandshake {
  let phase: HandshakePhase = "idle";

  return {
    phase: () => phase,
    hold(flush, releaseAndClose, timeoutMs = DRAFT_FLUSH_TIMEOUT_MS) {
      if (phase === "released") return false;
      if (phase === "in-flight") return true;
      phase = "in-flight";
      void settleWithTimeout(flush, timeoutMs).then(() => {
        phase = "released";
        releaseAndClose();
      });
      return true;
    },
  };
}

/** Resolves when `work` finishes or `timeoutMs` elapses. Never rejects. */
export function settleWithTimeout(
  work: () => Promise<void>,
  timeoutMs: number,
): Promise<"flushed" | "timeout"> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (reason: "flushed" | "timeout") => {
      if (settled) return;
      settled = true;
      resolve(reason);
    };
    const timer = setTimeout(() => finish("timeout"), timeoutMs);
    let workResult: Promise<void>;
    try {
      workResult = Promise.resolve(work());
    } catch {
      clearTimeout(timer);
      finish("flushed");
      return;
    }
    void workResult.then(
      () => {
        clearTimeout(timer);
        finish("flushed");
      },
      () => {
        clearTimeout(timer);
        finish("flushed");
      },
    );
  });
}
