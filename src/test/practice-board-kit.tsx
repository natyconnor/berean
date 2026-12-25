import { fireEvent, render } from "@testing-library/react";
import { beforeEach } from "vitest";

import {
  PracticeBoard,
  type PracticeVerse,
} from "@/components/memory/practice/practice-board";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { convexMock, LOADING } from "@/test/convex-mock";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { EsvChapterData } from "../../shared/esv-api";
import { verseRefKey } from "../../shared/verse-ref-key";

/*
 * What the practice board suites share: Psalm 23:1–2 as two Memorized verses
 * and as one passage card, and the Convex functions a run calls. Importing it
 * also gives every test in the file the empty starting state below.
 *
 * Mocks stay in each test file, where vitest hoists them: `convex/react`,
 * `convex-helpers/react/cache` and the router always, and `seededRandom` where
 * a First letters hint is checked word for word.
 */

export const listRecordingIds = convexMock.query(
  api.savedVerses.listRecordingIds,
);
export const getVerseDetail = convexMock.query(api.verseMemory.verseDetail);
export const getForPack = convexMock.query(api.passageMemory.getForPack);
export const getPassage = convexMock.action(api.esv.getPassage);
export const getChaptersBatch = convexMock.action(api.esv.getChaptersBatch);
export const recordVerse = convexMock.mutation(api.verseMemory.recordAttempt);
export const holdVerse = convexMock.mutation(api.verseMemory.holdAttempt);
export const applyHeldVerse = convexMock.mutation(
  api.verseMemory.applyHeldAttempt,
);
export const recordPassage = convexMock.mutation(
  api.passageMemory.recordAttempt,
);

beforeEach(() => {
  sessionStorage.clear();
  listRecordingIds.mockReturnValue([]);
  getVerseDetail.mockReturnValue(LOADING);
  getForPack.mockReturnValue(LOADING);
});

export function keyEnter(target: Element, repeat = false) {
  fireEvent.keyDown(target, { key: "Enter", repeat });
}

export function keyEnterUp(target: Element) {
  fireEvent.keyUp(target, { key: "Enter" });
}

export const PACK_ID = "pack_1" as Id<"packs">;
export const PASSAGE_ONE = "The Lord is my shepherd; I shall not want.";
export const PASSAGE_TWO = "He makes me lie down in green pastures.";
/** Two tries at verse 1: a miss close enough to stay Memorized, and a bad one. */
export const CLOSE_MISS = "The Lord is my shepherd I shall";
export const BAD_MISS = "nope";
/** A verse back in Learning: its result box, summary row and pack row. */
export const LEARN_AGAIN_LINE =
  "We'll learn it again, starting with fill in the blanks.";

export const psalm23: EsvChapterData = {
  canonical: "Psalm 23",
  copyright: "test",
  verses: [
    { number: 1, text: PASSAGE_ONE },
    { number: 2, text: PASSAGE_TWO },
  ],
};

export function span(startVerse: number, endVerse: number) {
  return { book: "Psalms", chapter: 23, startVerse, endVerse };
}

export const compositeVerse: PracticeVerse = {
  reference: span(1, 1),
  learnStage: 3,
  stageReps: 0,
  status: "reviewing",
  dueAt: getSessionNow() - 1000,
  ease: 2.3,
  intervalDays: 1,
  consecutiveCorrect: 1,
  lapses: 0,
  earlyReviewApplied: false,
  composite: {
    packId: PACK_ID,
    members: [span(1, 1), span(2, 2)],
    passageStatus: "reviewing",
  },
};

export function renderComposite() {
  return render(
    <TooltipProvider delayDuration={0}>
      <PracticeBoard
        kind="review"
        verses={[compositeVerse]}
        scopeLabel="Psalm 23"
        onExit={() => {}}
        exitLabel="Back to pack"
        // Live value once the recitation has been graded: the whole pack now
        // shares one future due date, so nothing is left due today.
        remainingDue={0}
      />
    </TooltipProvider>,
  );
}

export const VERSE_REF_ID = "vr_ps23_1" as Id<"verseRefs">;
export const SECOND_REF_ID = "vr_ps23_2" as Id<"verseRefs">;
export const HELD_ID = "held_1" as Id<"heldVerseAttempts">;
/** The two verses' card ids. */
export const FIRST_ID = verseRefKey(span(1, 1));
export const SECOND_ID = verseRefKey(span(2, 2));

export const reviewingVerse: PracticeVerse = {
  verseRefId: VERSE_REF_ID,
  reference: span(1, 1),
  learnStage: 3,
  stageReps: 0,
  status: "reviewing",
  dueAt: getSessionNow() - 1000,
  ease: 2.3,
  intervalDays: 5,
  consecutiveCorrect: 3,
  lapses: 0,
  earlyReviewApplied: false,
};

export const secondReviewingVerse: PracticeVerse = {
  ...reviewingVerse,
  verseRefId: SECOND_REF_ID,
  reference: span(2, 2),
};

export const stillDueSchedule = {
  status: "reviewing" as const,
  learnStage: 3,
  stageReps: 0,
  ease: 2.3,
  intervalDays: 5,
  dueAt: getSessionNow() - 1000,
  consecutiveCorrect: 3,
  lapses: 0,
  earlyReviewApplied: false,
};

export const heldSchedule = {
  ...stillDueSchedule,
  dueAt: getSessionNow() + 5 * 24 * 60 * 60 * 1000,
};
