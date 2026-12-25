import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FunctionReturnType } from "convex/server";
import type { ComponentProps } from "react";
import { expect } from "vitest";

import { PassageSession } from "@/components/memory/passage/passage-session";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import type { PassagePiece } from "@/lib/passage-pieces";
import { clearPassageStepInProgress } from "@/lib/passage-step-resume";
import { convexMock } from "@/test/convex-mock";
import { passageView as passageRow } from "@/test/fixtures";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { EsvChapterData } from "../../shared/esv-api";

/*
 * What the passage session suites share: Psalm 23:1–2 as a passage, the Convex
 * functions a session calls, and the steps a learner takes on its card.
 *
 * Mocks stay in each test file, where vitest hoists them: `convex/react`,
 * `convex-helpers/react/cache` and the router always, and `seededRandom` where
 * a First letters hint is checked word for word.
 */

export type ChapterResults = FunctionReturnType<
  typeof api.esv.getChaptersBatch
>;
export type HeldId = Id<"heldPassageAttempts">;

export const fetchChapters = convexMock.action(api.esv.getChaptersBatch);
export const recentReviews = convexMock.query(api.passageMemory.recentReviews);
export const introduceNext = convexMock.mutation(
  api.passageMemory.introduceNext,
);
export const recordAttempt = convexMock.mutation(
  api.passageMemory.recordAttempt,
);
export const holdAttempt = convexMock.mutation(api.passageMemory.holdAttempt);
export const applyHeldAttempt = convexMock.mutation(
  api.passageMemory.applyHeldAttempt,
);
export const notePracticeRecital = convexMock.mutation(
  api.passageMemory.notePracticeRecital,
);
export const markCelebrated = convexMock.mutation(
  api.passageMemory.markCelebrated,
);

export const PACK_ID = "pack_1" as Id<"packs">;
export const PASSAGE_ONE = "The Lord is my shepherd; I shall not want.";
export const PASSAGE_TWO = "He makes me lie down in green pastures.";
// Step 1 (first half lettered, with `seededRandom` mocked to 0) and the
// every-word First letters hints of each verse.
export const ONE_HALF = "T__ L___ i_ m_ s_______; _ _____ ___ ____.";
export const ONE_EVERY = "T__ L___ i_ m_ s_______; I s____ n__ w___.";
export const ONE_BLANK = "___ ____ __ __ ________; _ _____ ___ ____.";
export const TWO_HALF = "H_ m____ m_ l__ ____ __ _____ ________.";
export const TWO_EVERY = "H_ m____ m_ l__ d___ i_ g____ p_______.";
export const TWO_BLANK = "__ _____ __ ___ ____ __ _____ ________.";

/** Both verses, and verse 1 clean with verse 2 at 25%: 65%, a close miss. */
export const FULL = `${PASSAGE_ONE} ${PASSAGE_TWO}`;
export const WEAK_TWO = `${PASSAGE_ONE} He makes`;

export const psalm23: EsvChapterData = {
  canonical: "Psalm 23",
  copyright: "test",
  verses: [
    { number: 1, text: PASSAGE_ONE },
    { number: 2, text: PASSAGE_TWO },
  ],
};

export function piece(
  index: number,
  attachment: PassagePiece["attachment"],
  extra?: Partial<PassagePiece>,
): PassagePiece {
  return {
    index,
    book: "Psalms",
    chapter: 23,
    startVerse: index + 1,
    endVerse: index + 1,
    sectionIndex: extra?.sectionIndex ?? 0,
    attachment,
    learnStage: extra?.learnStage ?? 0,
    stageReps: extra?.stageReps ?? 0,
    ...extra,
  };
}

export function passageView(
  pieces: PassagePiece[],
  extra?: Partial<PassageView>,
): PassageView {
  const ropePieceIndexes = [];
  for (let index = 0; index < pieces.length; index += 1) {
    const item = pieces[index];
    if (
      !item ||
      (item.attachment !== "attached" && item.attachment !== "solid")
    ) {
      break;
    }
    ropePieceIndexes.push(index);
  }
  const frontierIndex = pieces.findIndex((item) => item.attachment !== "solid");
  return passageRow(pieces, {
    packId: PACK_ID,
    frontierIndex: frontierIndex === -1 ? pieces.length : frontierIndex,
    rehearsalStartIndex: ropePieceIndexes[0] ?? 0,
    ropePieceIndexes,
    ...extra,
  });
}

/** Learning: verses 1–2 practiced for the day, verse 3 due now. */
export function practicedDueView(extra?: Partial<PassageView>): PassageView {
  const now = getSessionNow();
  return passageView(
    [
      piece(0, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
      piece(1, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
      piece(2, "learning", { learnStage: 1, dueAt: now }),
    ],
    extra,
  );
}

/** Both verses known by heart. */
export const memorized = () => [
  piece(0, "solid", { learnStage: 3 }),
  piece(1, "solid", { learnStage: 3 }),
];
/** Psalm 23:1–2 as one multi-verse learning piece. */
export const onePiece = () => [
  piece(0, "solid", { learnStage: 3, startVerse: 1, endVerse: 2 }),
];
/** The next due date a saved review of {@link reviewView} returns. */
export const savedDue = () => getSessionNow() + 2 * DAY_MS;

export const verse = (number: number) => ({ chapter: 23, verse: number });
export const scores = (first: number, second: number) => [
  { ...verse(1), accuracy: first },
  { ...verse(2), accuracy: second },
];

/** A Memorized passage, due for review now. */
export function reviewView(extra?: Partial<PassageView>): PassageView {
  return passageView(memorized(), {
    status: "reviewing",
    intervalDays: 2,
    dueAt: getSessionNow() - 1,
    ...extra,
  });
}

/** For `beforeEach`: no history or marker, the text loads, and saves land. */
export function mockPassageSession() {
  // The passage's own review history: none, so never stale by misses.
  recentReviews.mockReturnValue([]);
  markCelebrated.mockResolvedValue(null);
  clearPassageStepInProgress(PACK_ID);
  sessionStorage.clear();
  fetchChapters.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
  introduceNext.mockResolvedValue(
    passageView([piece(0, "learning"), piece(1, "unreached")], {
      addsOnDay: 1,
      remainingIntroduces: 4,
      frontierIndex: 0,
    }),
  );
  recordAttempt.mockResolvedValue(
    passageView([piece(0, "attached", { learnStage: 2 })], {
      updatedAt: getSessionNow() + 1,
    }),
  );
}

/** For `beforeEach`: each review save returns the passage due in two days. */
export function mockMemorizedSaves() {
  const saved = () =>
    passageView(memorized(), { status: "reviewing", dueAt: savedDue() });
  recordAttempt.mockResolvedValue(saved());
  notePracticeRecital.mockResolvedValue(saved());
  holdAttempt.mockResolvedValue({ heldId: "held_1" as HeldId });
  applyHeldAttempt.mockResolvedValue(saved());
}

/** Forgets the saves so far, so a second run in one test counts afresh. */
export function clearSaves() {
  introduceNext.mockClear();
  recordAttempt.mockClear();
  holdAttempt.mockClear();
  applyHeldAttempt.mockClear();
  notePracticeRecital.mockClear();
}

type SessionProps = ComponentProps<typeof PassageSession>;

export function renderSession(
  view: PassageView,
  onExit: () => void = () => {},
  props?: Partial<SessionProps>,
) {
  return render(
    <TooltipProvider delayDuration={0}>
      <PassageSession
        packId={PACK_ID}
        view={view}
        packName="Psalm 23"
        onExit={onExit}
        {...props}
      />
    </TooltipProvider>,
  );
}

/** Standalone Review, which ends in a summary. */
export function renderReview(view: PassageView = reviewView()) {
  return renderSession(view, undefined, { endsAfterReview: true });
}

export const answerBox = () => screen.getByLabelText("Your recited passage");

export async function checkAnswer(
  answer: string,
  label = "Your recited passage",
) {
  const box = await screen.findByLabelText(label);
  await userEvent.click(box);
  await userEvent.paste(answer);
  const button = screen.getByRole("button", { name: /Check answer/ });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

/** {@link checkAnswer}, then wait for its score. */
export async function checkAndScore(answer: string, label?: string) {
  await checkAnswer(answer, label);
  await screen.findByText(/% correct/);
}

export async function clickButton(name: RegExp | string) {
  await userEvent.click(await screen.findByRole("button", { name }));
}

export function hintText(): string {
  return screen.getByLabelText("Hint").textContent ?? "";
}

/** A refresher step just opened: its header, and an empty, focused box. */
export async function expectFreshStep(header: string) {
  expect(await screen.findByText(header)).toBeInTheDocument();
  await waitFor(() => expect(answerBox()).toHaveFocus());
  expect(answerBox()).toHaveValue("");
}

// 40 distinct words a verse, so a two-verse range can score 84% and 85%.
export const LETTERS = "abcdefghijklmnopqrstuvwxyz";
export const longVerse = (number: number) =>
  Array.from(
    { length: 40 },
    (_, index) =>
      `${LETTERS[number]}${LETTERS[index % 26]}${LETTERS[Math.floor(index / 26)]}`,
  ).join(" ");
