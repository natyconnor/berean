import { useRef, useState } from "react";

import type { PassageRecallResultView } from "@/components/memory/passage/passage-recall-card";
import {
  gradeFirstLetters,
  PRACTICE_ONLY_RESULT,
  tryAnotherRefresher,
  type PassageRefresher,
} from "@/components/memory/passage/passage-refresher";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import type {
  ReviewSave,
  usePassageReview,
} from "@/components/memory/passage/use-passage-review";
import type { VerseRefresherKind } from "@/components/memory/practice/use-verse-refresher";
import { REFRESH_SAVE_ERROR } from "@/lib/memory-copy";
import { PASSAGE_PASS_ACCURACY } from "@/lib/passage-frontier";
import { nextReviewSentence } from "@/lib/review-session-attempts";

import type { Id } from "../../../../convex/_generated/dataModel";

/** Counted tries that one save landed, and the passage after them. */
export interface CountedTries {
  /** A replaced first try, if any, then the saved one. */
  accuracies: number[];
  view: PassageView;
  refresherUsed: boolean;
}

/**
 * A Memorized passage's tries and the result each one shows, shared by its
 * Review and Refresh sessions: First letters steps, practice recitals, and
 * counted From memory tries. A save that fails after the result is up turns
 * its main action into Try again, which resends the same try.
 */
export function useMemorizedTries({
  packId,
  review,
  refresher,
  onCounted,
  onPracticed,
  countedLine = null,
}: {
  packId: Id<"packs">;
  review: ReturnType<typeof usePassageReview>;
  refresher: PassageRefresher;
  onCounted: (tries: CountedTries) => void;
  /** A practice recital's save, which may have cleared shaky verses. */
  onPracticed: (view: PassageView) => void;
  /** Shown under a counted refresher result. */
  countedLine?: string | null;
}) {
  const [resultView, setResultView] = useState<PassageRecallResultView | null>(
    null,
  );
  /** Try again on a failed save resends this, with the same result. */
  const retrySaveRef = useRef<(() => Promise<void>) | null>(null);

  /** How many refreshers have opened, to spot a practice save that lands late. */
  const refreshersOpened = useRef(0);

  function openRefresher(kind: VerseRefresherKind) {
    refreshersOpened.current += 1;
    setResultView(null);
    refresher.open(kind);
  }

  /** Run a save whose failure shows on the result, with Try again. */
  async function saveOnResult(
    save: () => Promise<PassageRecallResultView | null>,
  ): Promise<void> {
    retrySaveRef.current = () => saveOnResult(save);
    const shown = await save();
    if (!shown) {
      setResultView({ tryAgain: true, saveError: REFRESH_SAVE_ERROR });
      return;
    }
    retrySaveRef.current = null;
    setResultView(shown);
  }

  /**
   * Save a counted review try; a From memory try after a held miss replaces
   * it. Resolves its next due date, or null on failure.
   */
  async function saveReview(
    save: ReviewSave,
    replaceHeld = false,
  ): Promise<number | null> {
    try {
      const { view, replaced } = await review.record(packId, save, replaceHeld);
      onCounted({
        // A From memory try that replaces a held miss keeps both tries.
        accuracies: replaced
          ? [replaced.accuracy, save.accuracy]
          : [save.accuracy],
        view,
        refresherUsed: save.refresherUsed === true,
      });
      return view.dueAt;
    } catch {
      return null;
    }
  }

  /** The refresher's own From memory try, saved as today's review. */
  async function saveCountedRefresher(save: ReviewSave) {
    const counted: ReviewSave = { ...save, refresherUsed: true };
    const replaceHeld = refresher.kind === "after-miss";
    await saveOnResult(async () => {
      const dueAt = await saveReview(counted, replaceHeld);
      return dueAt === null
        ? null
        : {
            closingLine: nextReviewSentence(dueAt, save.now),
            countedLine,
            offer:
              save.accuracy < PASSAGE_PASS_ACCURACY
                ? tryAnotherRefresher(() => openRefresher("practice"))
                : undefined,
          };
    });
  }

  /**
   * Clearing shaky verses is a bonus, so the result doesn't wait for its save,
   * which stays pending for as long as the learner is offline.
   */
  function practice(save: ReviewSave) {
    const openedBefore = refreshersOpened.current;
    void review.notePractice(packId, save).then((view) => {
      // A refresher opened since then keeps the hints it started with.
      if (view && refreshersOpened.current === openedBefore) onPracticed(view);
    });
    setResultView({
      ...PRACTICE_ONLY_RESULT,
      offer:
        refresher.isOpen && save.accuracy < 100
          ? tryAnotherRefresher(() => openRefresher("practice"))
          : undefined,
    });
  }

  function firstLetters(save: Pick<ReviewSave, "accuracy" | "verseScores">) {
    const missed = save.accuracy < PASSAGE_PASS_ACCURACY;
    setResultView({
      firstLetters: true,
      tryAgain: gradeFirstLetters(refresher, save.verseScores, missed),
    });
  }

  /** Continue, or Try again, on a First letters result. */
  function continueFirstLetters() {
    const retry = resultView?.tryAgain === true;
    setResultView(null);
    if (!retry) refresher.continueToNext();
  }

  /** Resend a failed save. False when there is none, so Continue continues. */
  async function retrySave(): Promise<boolean> {
    const retry = retrySaveRef.current;
    if (!retry) return false;
    await retry();
    return true;
  }

  return {
    resultView,
    setResultView,
    openRefresher,
    saveOnResult,
    saveReview,
    saveCountedRefresher,
    practice,
    firstLetters,
    continueFirstLetters,
    retrySave,
  };
}
