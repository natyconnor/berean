import { useCallback } from "react";
import { useMutation } from "convex/react";

import type { DiffToken } from "@/lib/diff-words";
import { devLog } from "@/lib/dev-log";
import type { MemorySchedule } from "@/lib/memory-scheduler";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { saveStamp } from "@/lib/server-clock";
import {
  classifyVerseAttempt,
  verseAttemptAccuracy,
} from "./verse-attempt-quality";

/** Memory session modes; stored `"deck"` attempts are legacy Study rows. */
export type VerseAttemptMode = "learn" | "review" | "practice";

export type RecordVerseAttemptResult =
  { ok: true; schedule: MemorySchedule | null } | { ok: false };

const NOTHING_TO_GRADE: RecordVerseAttemptResult = {
  ok: true,
  schedule: null,
};

interface RecordVerseAttemptInput {
  /** Every verse card carries its id. Without one, nothing is saved. */
  verseRefId?: Id<"verseRefs">;
  tokens: ReadonlyArray<DiffToken>;
  stage: number;
  mode: VerseAttemptMode;
  durationMs?: number;
  /** Word count of the verse text; forwarded to the scheduler's length curve. */
  wordCount?: number;
  /** Reuse on retry so a lost reply cannot insert a second row. */
  now?: number;
  hint?: "first-letters";
  holdSchedule?: boolean;
  refresherUsed?: boolean;
  replaceHeldId?: Id<"heldVerseAttempts">;
}

/**
 * Saves a graded verse attempt through `verseMemory.recordAttempt`.
 *
 * `{ ok: true, schedule }` on a saved grade (`schedule` is null when there is
 * nothing to grade or the verse is not hearted). `{ ok: false }` when the
 * mutation fails. Never rejects, so it can't perturb the UI.
 */
export function useRecordVerseAttempt(): (
  input: RecordVerseAttemptInput,
) => Promise<RecordVerseAttemptResult> {
  const recordAttempt = useMutation(api.verseMemory.recordAttempt);

  return useCallback(
    async (input) => {
      const quality = classifyVerseAttempt(input.tokens);
      if (!quality || !input.verseRefId) return NOTHING_TO_GRADE;
      const now = input.now ?? Date.now();
      try {
        const schedule = await recordAttempt({
          verseRefId: input.verseRefId,
          quality,
          accuracy: verseAttemptAccuracy(input.tokens),
          stage: input.stage,
          mode: input.mode,
          durationMs: input.durationMs,
          now,
          wordCount: input.wordCount,
          // Lets the scheduler land a learning soft lock on the start of the
          // learner's next local day instead of a rolling 24 hours.
          tzOffsetMinutes: new Date(now).getTimezoneOffset(),
          ...saveStamp(now),
          ...(input.hint ? { hint: input.hint } : {}),
          ...(input.holdSchedule ? { holdSchedule: true } : {}),
          ...(input.refresherUsed ? { refresherUsed: true } : {}),
          ...(input.replaceHeldId
            ? { replaceHeldId: input.replaceHeldId }
            : {}),
        });
        return { ok: true, schedule };
      } catch (error: unknown) {
        devLog.warn("verseMemory", "recordAttempt failed", error);
        return { ok: false };
      }
    },
    [recordAttempt],
  );
}
