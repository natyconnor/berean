import { useMemo } from "react";
import { useQuery } from "convex-helpers/react/cache";

import type { CompositePassageSegment } from "@/hooks/use-esv-composite-passage";
import { useEsvReference } from "@/hooks/use-esv-reference";
import { useLiveNow } from "@/hooks/use-live-now";
import { isReviewPhase, type MemoryStatus } from "@/lib/memory-scheduler";
import { practiceMoreReps } from "@/lib/memory-session";
import { isStaleVerse } from "@/lib/memory-stale";
import type { PassageVerseKey } from "@/lib/passage-shaky";
import {
  type HintToken,
  countVerseWords,
  halfFirstLetters,
  hintForProgress,
  maskVerseText,
  seededRandom,
} from "@/lib/verse-hint";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { VerseRef } from "../../../../shared/verse-ref";
import { firstLettersHintText } from "../passage/use-passage-review";
import type { useVerseRefresher } from "./use-verse-refresher";

type VerseRefresher = ReturnType<typeof useVerseRefresher>;

/** The pack passage a composite card recites, in place of one verse's text. */
export interface CompositeCardPassage {
  /** Pack name, shown instead of a verse reference. */
  title: string;
  verseCount: number;
  text: string;
  segments: CompositePassageSegment[];
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * A due Memorized passage's text verse by verse, and the verses its first
 * First letters step hints: only its shaky verses and the held miss's weak
 * ones.
 */
export interface PassageHint {
  segments: readonly CompositePassageSegment[];
  targets: readonly PassageVerseKey[];
}

/**
 * A Refresh First letters hint. Step 1: a random half of first letters on
 * each hinted verse, every other word blank. The every-word step: first
 * letters on every word, which on a passage is only the verses step 1 missed,
 * the rest blank in place.
 */
function refresherFirstLetters({
  refresher,
  verseTexts,
  passageHint,
}: {
  refresher: Pick<VerseRefresher, "phase" | "seed" | "everyWordVerses">;
  /** A verse card's text, verse by verse. */
  verseTexts: readonly string[];
  passageHint: PassageHint | undefined;
}): HintToken[] {
  const { phase, everyWordVerses } = refresher;
  const random = seededRandom(refresher.seed);
  if (passageHint) {
    const text =
      phase === "step1"
        ? firstLettersHintText(
            passageHint.segments,
            passageHint.targets,
            random,
          )
        : firstLettersHintText(passageHint.segments, everyWordVerses);
    return [{ text, word: false, masked: false }];
  }
  if (phase !== "step1") {
    return maskVerseText(verseTexts.join(" "), "first-letters");
  }
  return verseTexts.flatMap((text, index) => [
    ...(index > 0 ? [{ text: " ", word: false, masked: false }] : []),
    ...halfFirstLetters(text, random),
  ]);
}

/**
 * The text a practice card asks for, with as much of it hinted as the
 * learner's step or refresher calls for, and whether it has gone stale.
 */
export function usePracticeCardVerse({
  reference,
  verseRefId,
  composite,
  passageHint,
  passageStale,
  status,
  learnStage,
  stageReps,
  practiceMore,
  checkStale,
  refresher,
}: {
  reference: VerseRef;
  verseRefId: Id<"verseRefs"> | undefined;
  composite: CompositeCardPassage | null;
  passageHint: PassageHint | undefined;
  passageStale: boolean;
  status: MemoryStatus;
  learnStage: number;
  stageReps: number;
  practiceMore: boolean;
  /** Look up whether a Memorized verse is stale. */
  checkStale: boolean;
  refresher: VerseRefresher;
}) {
  // A composite card recites many spans, so it takes its text from the pack's
  // concatenated passage instead of a single chapter slice.
  const single = useEsvReference(composite ? null : reference);
  const data = composite ? null : single.data;
  const versePlainText = composite
    ? composite.text
    : data
      ? data.verses.map((v) => v.text).join(" ")
      : "";

  const liveNow = useLiveNow();
  const staleDetail = useQuery(
    api.verseMemory.verseDetail,
    checkStale && !composite && isReviewPhase(status) && verseRefId
      ? { verseRefId, now: liveNow }
      : "skip",
  );
  const stale = passageHint
    ? passageStale
    : staleDetail != null &&
      isStaleVerse({
        status: staleDetail.status,
        dueAt: staleDetail.dueAt,
        intervalDays: staleDetail.intervalDays,
        now: liveNow,
        startedOverAt: staleDetail.startedOverAt,
        lastReviews: staleDetail.attempts,
      });

  const { firstLetters, phase, seed, everyWordVerses } = refresher;
  const { hintStage, tokens, wordCount } = useMemo(() => {
    const wc = countVerseWords(versePlainText);
    if (firstLetters) {
      return {
        hintStage: "first-letters" as const,
        tokens: refresherFirstLetters({
          refresher: { phase, seed, everyWordVerses },
          verseTexts: data?.verses.map((verse) => verse.text) ?? [
            versePlainText,
          ],
          passageHint,
        }),
        wordCount: wc,
      };
    }
    if (phase === "step2") {
      return {
        hintStage: "hidden" as const,
        tokens: maskVerseText(versePlainText, "hidden"),
        wordCount: wc,
      };
    }
    const hint = hintForProgress(
      learnStage,
      practiceMore ? practiceMoreReps(learnStage, wc) : stageReps,
      wc,
    );
    return {
      hintStage: hint.stage,
      tokens: maskVerseText(versePlainText, hint.stage, {
        density: hint.density,
        seed: hint.seed,
      }),
      wordCount: wc,
    };
  }, [
    versePlainText,
    data,
    learnStage,
    stageReps,
    practiceMore,
    phase,
    firstLetters,
    seed,
    everyWordVerses,
    passageHint,
  ]);

  return {
    /** One verse card's text by verse number. Absent on a passage card. */
    verses: data?.verses,
    versePlainText,
    wordCount,
    hintStage,
    tokens,
    stale,
    loading: composite ? composite.loading : single.loading,
    error: composite ? composite.error : single.error,
    retryLoad: composite ? composite.retry : single.retry,
  };
}
