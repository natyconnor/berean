import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, expect } from "vitest";

import {
  PracticeBoard,
  type PracticeVerse,
} from "@/components/memory/practice/practice-board";
import { getSessionNow } from "@/hooks/use-live-now";
import { NEED_A_REFRESHER_LABEL, refresherHeader } from "@/lib/memory-copy";
import { DAY_MS } from "@/lib/memory-scheduler";
import { convexMock, LOADING } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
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

export const psalm23 = esvChapter("Psalm 23", [PASSAGE_ONE, PASSAGE_TWO]);

export function span(startVerse: number, endVerse: number) {
  return { book: "Psalms", chapter: 23, startVerse, endVerse };
}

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

export const compositeVerse: PracticeVerse = {
  reference: span(1, 1),
  ...stillDueSchedule,
  intervalDays: 1,
  consecutiveCorrect: 1,
  composite: {
    packId: PACK_ID,
    members: [span(1, 1), span(2, 2)],
    passageStatus: "reviewing",
  },
};

type BoardProps = ComponentProps<typeof PracticeBoard>;

/** A review of {@link reviewingVerse}, unless the test says otherwise. */
export function renderBoard(props: Partial<BoardProps> = {}) {
  return renderWithProviders(
    <PracticeBoard
      kind="review"
      verses={[reviewingVerse]}
      scopeLabel="Memory"
      onExit={() => {}}
      remainingDue={0}
      {...props}
    />,
  );
}

/** A review of both verses. */
export function renderReview(props: Partial<BoardProps> = {}) {
  return renderBoard({
    verses: [reviewingVerse, secondReviewingVerse],
    ...props,
  });
}

export function renderComposite() {
  return renderBoard({
    verses: [compositeVerse],
    scopeLabel: "Psalm 23",
    exitLabel: "Back to pack",
    // Live value once the recitation has been graded: the whole pack now
    // shares one future due date, so nothing is left due today.
    remainingDue: 0,
  });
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
  ...stillDueSchedule,
};

export const secondReviewingVerse: PracticeVerse = {
  ...reviewingVerse,
  verseRefId: SECOND_REF_ID,
  reference: span(2, 2),
};

/** Memorized, and not due for three days: a try only practices. */
export const notDueVerse: PracticeVerse = {
  ...reviewingVerse,
  dueAt: getSessionNow() + 3 * DAY_MS,
};

export const heldSchedule = {
  ...stillDueSchedule,
  dueAt: getSessionNow() + 5 * DAY_MS,
};

/** For `beforeEach`: the text loads, and every verse save lands. */
export function mockVerseSaves() {
  getPassage.mockResolvedValue(psalm23);
  recordVerse.mockResolvedValue(heldSchedule);
  holdVerse.mockResolvedValue({ heldId: HELD_ID });
  applyHeldVerse.mockResolvedValue({ applied: true, schedule: heldSchedule });
}

export function expectNoProgressWrite() {
  expect(recordVerse).not.toHaveBeenCalled();
  expect(holdVerse).not.toHaveBeenCalled();
  expect(applyHeldVerse).not.toHaveBeenCalled();
}

/** Types `text` as the verse, or as the whole passage, and checks it. */
export async function recite(
  text: string,
  label: "Your verse" | "Your recited passage" = "Your verse",
) {
  await userEvent.click(await screen.findByLabelText(label));
  await userEvent.paste(text);
  const check = screen.getByRole("button", { name: /Check answer/ });
  await waitFor(() => expect(check).toBeEnabled());
  await userEvent.click(check);
}

/** The card fades in from opacity 0 on mount; wait until its link shows. */
export async function findRefresherLink(): Promise<HTMLElement> {
  const link = await screen.findByRole("button", {
    name: NEED_A_REFRESHER_LABEL,
  });
  await waitFor(() => expect(link).toBeVisible());
  return link;
}

/** Waits for a refresher's First letters step, which fades in. */
export async function findRefresherStep1() {
  const header = await screen.findByText(refresherHeader(1));
  await waitFor(() => expect(header).toBeVisible());
}

/**
 * A refresher's First letters step with no mistakes, then Continue to From
 * memory. `openLabel` is the button that opens it, if it isn't open yet.
 */
export async function passRefresherStep1(
  openLabel?: string,
  fullText = PASSAGE_ONE,
) {
  if (openLabel) {
    await userEvent.click(
      await screen.findByRole("button", { name: openLabel }),
    );
  }
  await findRefresherStep1();
  await recite(fullText);
  await userEvent.click(
    await screen.findByRole("button", { name: /Continue/ }),
  );
  expect(await screen.findByText(refresherHeader(2))).toBeVisible();
}
