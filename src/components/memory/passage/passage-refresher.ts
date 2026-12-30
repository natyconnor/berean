import type { PassageRecallResultView } from "@/components/memory/passage/passage-recall-card";
import type { useVerseRefresher } from "@/components/memory/practice/use-verse-refresher";
import {
  NEED_A_REFRESHER_LABEL,
  NEED_A_REFRESHER_PASSAGE_TOOLTIP,
  PRACTICE_ONLY_CLOSING,
  TRY_ANOTHER_REFRESHER_LABEL,
} from "@/lib/memory-copy";
import { missedVerses, type PassageVerseScore } from "@/lib/passage-shaky";

/* What the Learn, Review and Refresh sessions share about the refresher. */

export type PassageRefresher = ReturnType<typeof useVerseRefresher>;

type RefresherOffer = NonNullable<PassageRecallResultView["offer"]>;

/** A result that saved nothing. */
export const PRACTICE_ONLY_RESULT = {
  practiceOnly: true,
  closingLine: PRACTICE_ONLY_CLOSING,
} as const satisfies PassageRecallResultView;

/** The outlined "Need a refresher?" beside Continue after a miss. */
export function needARefresher(onClick: () => void): RefresherOffer {
  return {
    label: NEED_A_REFRESHER_LABEL,
    tooltip: NEED_A_REFRESHER_PASSAGE_TOOLTIP,
    onClick,
  };
}

export function tryAnotherRefresher(onClick: () => void): RefresherOffer {
  return { label: TRY_ANOTHER_REFRESHER_LABEL, onClick };
}

/**
 * Grade a First letters try, which saves nothing. Step 1 always continues (no
 * Try again), into an every-word step on its verses under 85% when there are
 * any; the every-word step offers Try again under 85%. Returns whether it does.
 */
export function gradeFirstLetters(
  refresher: PassageRefresher,
  scores: readonly PassageVerseScore[],
  missed: boolean,
): boolean {
  if (refresher.phase === "step1") {
    const weak = missedVerses(scores);
    if (weak.length > 0) refresher.needEveryWord(weak);
  }
  return refresher.phase === "every-word" && missed;
}
