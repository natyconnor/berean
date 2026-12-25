import type { JSX } from "react";

import type { PassageRecallResult } from "@/components/memory/passage/passage-recall-card";
import { wholePassageRecall } from "@/components/memory/passage/passage-recalls";
import { PRACTICE_ONLY_RESULT } from "@/components/memory/passage/passage-refresher";
import {
  RECITE_IT_ALL_LABEL,
  verseScores,
} from "@/components/memory/passage/passage-session-model";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { SessionRecall } from "@/components/memory/passage/session-recall";
import { useMemorizedTries } from "@/components/memory/passage/use-memorized-tries";
import type { PassageProgress } from "@/components/memory/passage/use-passage-progress";
import {
  usePassageReview,
  type ReviewSave,
} from "@/components/memory/passage/use-passage-review";
import type { PassageText } from "@/components/memory/passage/use-passage-text";
import {
  useVerseRefresher,
  type VerseRefresherKind,
} from "@/components/memory/practice/use-verse-refresher";
import { COUNTED_TODAY_CLOSING } from "@/lib/memory-copy";

import type { Id } from "../../../../convex/_generated/dataModel";

interface RefreshSessionProps {
  packId: Id<"packs">;
  packName: string;
  view: PassageView;
  text: PassageText;
  progress: PassageProgress;
  /** "pre-try" counts its From memory try; "practice" never does. */
  openAs: VerseRefresherKind;
  /**
   * A Learning passage's Refresh (S14): the pieces learned when it opened
   * (R39). Practice only, and nothing in it is saved. Null on a Memorized one.
   */
  learnedPieces: readonly number[] | null;
  onReviewed: (view: PassageView) => void;
  onPracticed: (view: PassageView) => void;
  /** Continue on its result goes straight back to where it was started. */
  onLeave: () => void;
}

/** ••• or summary Refresh: opens in the refresher and never leaves it. */
export function RefreshSession({
  packId,
  packName,
  view,
  text,
  progress,
  openAs,
  learnedPieces,
  onReviewed,
  onPracticed,
  onLeave,
}: RefreshSessionProps): JSX.Element {
  const { pieces } = progress.session;
  const refresher = useVerseRefresher(openAs);
  const review = usePassageReview();
  const tries = useMemorizedTries({
    packId,
    review,
    refresher,
    onCounted: (counted) => onReviewed(counted.view),
    onPracticed,
    countedLine: COUNTED_TODAY_CLOSING,
  });
  const recall = wholePassageRecall({
    packName,
    pieces,
    indexes: learnedPieces ?? pieces.map((_, index) => index),
    text,
    segments: text.segments,
    targets: progress.shakyVerses,
    refresher,
  });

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
    } else if (learnedPieces) {
      tries.setResultView(PRACTICE_ONLY_RESULT);
    } else if (refresher.kind === "practice") {
      await tries.practice(save);
    } else {
      await tries.saveCountedRefresher(save);
    }
    return true;
  }

  async function continueAfterResult(): Promise<boolean> {
    if (await tries.retrySave()) return false;
    if (refresher.firstLetters) {
      tries.continueFirstLetters();
      return true;
    }
    onLeave();
    return false;
  }

  return (
    <div className="space-y-3">
      <SessionRecall
        recall={recall}
        view={view}
        phaseLabel={RECITE_IT_ALL_LABEL}
        refresher={refresher}
        resultView={tries.resultView}
        onSubmit={grade}
        onContinueAfterResult={continueAfterResult}
      />
    </div>
  );
}
