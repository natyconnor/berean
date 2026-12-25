import { useState, type JSX } from "react";

import type { PassageRecallResult } from "@/components/memory/passage/passage-recall-card";
import { wholePassageRecall } from "@/components/memory/passage/passage-recalls";
import { needARefresher } from "@/components/memory/passage/passage-refresher";
import {
  RECITE_IT_ALL_LABEL,
  SAVE_ATTEMPT_ERROR,
  verseScores,
} from "@/components/memory/passage/passage-session-model";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import {
  withCountedTries,
  withPracticeTry,
  type SavedReview,
} from "@/components/memory/passage/review-session-model";
import { SessionRecall } from "@/components/memory/passage/session-recall";
import {
  useMemorizedTries,
  type CountedTries,
} from "@/components/memory/passage/use-memorized-tries";
import type { PassageProgress } from "@/components/memory/passage/use-passage-progress";
import {
  usePassageReview,
  usePassageStale,
  type ReviewSave,
} from "@/components/memory/passage/use-passage-review";
import type { PassageText } from "@/components/memory/passage/use-passage-text";
import { useVerseRefresher } from "@/components/memory/practice/use-verse-refresher";
import { getSessionNow } from "@/hooks/use-live-now";
import { REFRESH_SAVE_ERROR } from "@/lib/memory-copy";
import { previewNextSchedule } from "@/lib/memory-schedule-preview";
import { isDueForReview } from "@/lib/memory-scheduler";
import { PASSAGE_PASS_ACCURACY } from "@/lib/passage-frontier";
import { nextReviewSentence } from "@/lib/review-session-attempts";
import { getViewerTimeZone } from "@/lib/viewer-timezone";

import type { Id } from "../../../../convex/_generated/dataModel";

interface ReviewSessionProps {
  packId: Id<"packs">;
  packName: string;
  view: PassageView;
  now: number;
  text: PassageText;
  progress: PassageProgress;
  /**
   * Opened on a Memorized passage that is not due (Practice anytime): every
   * try and refresher is practice only, and Continue leaves (R40).
   */
  practiceOnly: boolean;
  onReviewed: (view: PassageView) => void;
  onPracticed: (view: PassageView) => void;
  /** The header's save error; null clears it. */
  onSaveError: (message: string | null) => void;
  /** Continue past a result, with the tries counted so far. */
  onContinue: (saved: SavedReview | null) => void;
  onLeave: () => void;
}

/** Reciting a Memorized passage from memory, with its optional refresher. */
export function ReviewSession({
  packId,
  packName,
  view,
  now,
  text,
  progress,
  practiceOnly,
  onReviewed,
  onPracticed,
  onSaveError,
  onContinue,
  onLeave,
}: ReviewSessionProps): JSX.Element {
  const { status, dueAt, shakyVerses, session } = progress;
  const reference = text.references[0];
  const [saved, setSaved] = useState<SavedReview | null>(null);
  // A cold miss on a due passage is held on the server (as S5 holds a verse):
  // Continue, leaving, the next load or the backstop counts it, and only a
  // finished From memory try replaces it. Its weak verses are hinted right
  // away.
  const refresher = useVerseRefresher();
  const review = usePassageReview();
  const tries = useMemorizedTries({
    packId,
    review,
    refresher,
    onCounted: adoptCounted,
    onPracticed,
  });

  // Null only if the passage was started over elsewhere since it opened.
  const memorized = status === "building" ? null : { status, dueAt };
  const due = memorized !== null && isDueForReview(memorized, now);
  // Undefined until the recent reviews load.
  const stale = usePassageStale(
    memorized && {
      packId,
      ...memorized,
      intervalDays: view.intervalDays,
      startedOverAt: view.startedOverAt,
    },
    now,
  );
  const recall = wholePassageRecall({
    packName,
    pieces: session.pieces,
    indexes: session.pieces.map((_, index) => index),
    text,
    segments: text.segments,
    targets: review.hintTargets(shakyVerses),
    refresher,
  });

  function adoptCounted(counted: CountedTries): SavedReview {
    const next = withCountedTries(saved, counted, packName, reference);
    setSaved(next);
    onReviewed(counted.view);
    return next;
  }

  /** Hold a cold miss on the server. Nothing counts until it is applied. */
  async function holdMiss(
    save: ReviewSave,
    schedule: NonNullable<typeof memorized>,
  ) {
    const preview = previewNextSchedule(
      {
        ...schedule,
        learnStage: 3,
        stageReps: view.stageReps,
        ease: view.ease,
        intervalDays: view.intervalDays,
        consecutiveCorrect: view.consecutiveCorrect,
        lapses: view.lapses,
        earlyReviewApplied: view.earlyReviewApplied,
      },
      {
        quality: save.quality,
        accuracy: save.accuracy,
        mode: "review",
        now: getSessionNow(),
        timeZone: getViewerTimeZone(),
        item: "passage",
      },
    );
    const shown = {
      closingLine: preview
        ? nextReviewSentence(preview.dueAt, getSessionNow())
        : null,
      offer: needARefresher(() => tries.openRefresher("after-miss")),
      focusOffer: true,
    };
    await tries.saveOnResult(async () => {
      try {
        await review.hold(packId, save);
        return shown;
      } catch {
        return null;
      }
    });
  }

  /** A typed try, cold or inside the refresher. False when it didn't save. */
  async function grade(result: PassageRecallResult): Promise<boolean> {
    const save: ReviewSave = {
      quality: result.quality,
      accuracy: result.accuracy,
      durationMs: result.durationMs,
      now: Date.now(),
      verseScores: verseScores(result.tokens, text.verses),
    };
    if (refresher.firstLetters) {
      tries.firstLetters(save);
    } else if (refresher.kind === "practice" || practiceOnly) {
      await tries.practice(save);
      setSaved((current) =>
        withPracticeTry(current, save.accuracy, packName, reference),
      );
    } else if (refresher.phase === "step2") {
      await tries.saveCountedRefresher(save);
    } else if (memorized && due && save.accuracy < PASSAGE_PASS_ACCURACY) {
      await holdMiss(save, memorized);
    } else {
      const counted = (await tries.saveReview(save)) !== null;
      onSaveError(counted ? null : SAVE_ATTEMPT_ERROR);
      return counted;
    }
    return true;
  }

  /** Continue (or Try again) on a result, or on a refresher step. */
  async function continueAfterResult(): Promise<boolean> {
    if (await tries.retrySave()) return false;
    if (refresher.firstLetters) {
      tries.continueFirstLetters();
      return true;
    }
    if (practiceOnly) {
      // Straight back to where Practice anytime started, with no summary or
      // prompt flashing up while it goes.
      onLeave();
      return false;
    }
    let latest = saved;
    if (!refresher.isOpen && review.heldMiss) {
      try {
        const applied = await review.applyHeld();
        if (applied?.view) {
          latest = adoptCounted({
            accuracies: [applied.save.accuracy],
            view: applied.view,
            refresherUsed: false,
          });
        }
      } catch {
        tries.setResultView((current) => ({
          ...current,
          tryAgain: true,
          saveError: REFRESH_SAVE_ERROR,
        }));
        return false;
      }
    }
    refresher.close();
    tries.setResultView(null);
    onContinue(latest);
    return true;
  }

  return (
    <div className="space-y-3">
      <SessionRecall
        recall={recall}
        view={view}
        phaseLabel={RECITE_IT_ALL_LABEL}
        refresher={refresher}
        onRefresher={
          // Waits for the recent reviews, which decide the stale prompt (S12).
          (due || practiceOnly) &&
          stale !== undefined &&
          !refresher.isOpen &&
          text.ready &&
          recall.versePlainText !== ""
            ? () => tries.openRefresher(practiceOnly ? "practice" : "pre-try")
            : undefined
        }
        stale={stale === true}
        resultView={tries.resultView}
        onSubmit={grade}
        onContinueAfterResult={continueAfterResult}
      />
    </div>
  );
}
