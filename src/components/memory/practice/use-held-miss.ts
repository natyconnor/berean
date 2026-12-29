import {
  type MutableRefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import type { Id } from "../../../../convex/_generated/dataModel";
import type { RecordVerseAttemptResult } from "@/components/memory/attempt/use-record-verse-attempt";

/** A held cold miss: a verse's, or a whole passage's on its Today card. */
export type HeldAttemptId = Id<"heldVerseAttempts"> | Id<"heldPassageAttempts">;

/** A cold miss saved on the server but not yet counted. */
export interface HeldMiss {
  id: HeldAttemptId;
  /** The held try's accuracy, for the session summary row. */
  accuracy: number;
}

/**
 * The cold miss a review card is holding while the learner decides on a
 * refresher. Applying it counts the miss. Leaving the card applies it too: on
 * unmount, on `pagehide`, and through `leaveRef` (Back, Home, or a jump to
 * another part of Today, which can run before the card unmounts). `leaveRef`
 * resolves once the miss has counted.
 *
 * The miss lives in a ref so two paths can't apply it twice: whichever takes
 * it first owns it, and puts it back if the apply fails. `hasHeldTry` mirrors
 * it for rendering.
 */
export function useHeldMiss({
  apply,
  onApplied,
  leaveRef,
}: {
  apply: (miss: HeldMiss) => Promise<RecordVerseAttemptResult>;
  /** The miss was applied, so it counted as today's review. */
  onApplied: () => void;
  leaveRef?: MutableRefObject<(() => Promise<void>) | undefined>;
}) {
  const heldRef = useRef<HeldMiss | null>(null);
  const [hasHeldTry, setHasHeldTry] = useState(false);

  function put(miss: HeldMiss | null) {
    heldRef.current = miss;
    setHasHeldTry(miss !== null);
  }

  function take(): HeldMiss | null {
    const miss = heldRef.current;
    if (miss) put(null);
    return miss;
  }

  async function applyMiss(
    miss: HeldMiss,
    run: (miss: HeldMiss) => Promise<RecordVerseAttemptResult>,
  ): Promise<RecordVerseAttemptResult> {
    const result = await run(miss);
    if (result.ok) onApplied();
    else put(miss);
    return result;
  }

  /** Count the held miss now. Nothing held is a success with no schedule. */
  async function applyHeld(): Promise<RecordVerseAttemptResult> {
    const miss = take();
    if (!miss) return { ok: true, schedule: null };
    return await applyMiss(miss, apply);
  }

  const flushLatest = useEffectEvent(() => applyHeld());

  useEffect(() => {
    const flush = () => void flushLatest();
    if (leaveRef) {
      leaveRef.current = async () => {
        await flushLatest();
      };
    }
    window.addEventListener("pagehide", flush);
    return () => {
      if (leaveRef) leaveRef.current = undefined;
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [leaveRef]);

  return {
    hasHeldTry,
    /** The held miss, without taking it. */
    peek: (): HeldMiss | null => heldRef.current,
    hold: (miss: HeldMiss) => put(miss),
    /** The after-miss refresher's counted try replaced the held miss. */
    clear: () => put(null),
    applyHeld,
  };
}
