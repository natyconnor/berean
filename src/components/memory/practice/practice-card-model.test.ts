import { describe, expect, it } from "vitest";

import { REFRESH_SAVE_ERROR } from "@/lib/memory-copy";
import type { MemorySchedule } from "@/lib/memory-scheduler";
import { nextReviewResultLine } from "@/lib/review-session-attempts";

import {
  initialPracticeCardState,
  practiceCardReducer,
  practiceCardView,
  type CheckedTry,
  type PracticeCardAction,
  type PracticeCardState,
  type PracticeCardViewInput,
} from "./practice-card-model";

const NOW = 1_700_000_000_000;

const SCHEDULE: MemorySchedule = {
  status: "reviewing",
  learnStage: 3,
  stageReps: 0,
  ease: 2.3,
  intervalDays: 4,
  dueAt: NOW + 4 * 24 * 60 * 60 * 1000,
  consecutiveCorrect: 2,
  lapses: 0,
  earlyReviewApplied: false,
};

const COUNTED_TRY: CheckedTry = {
  practiceOnly: false,
  counted: true,
  practiceReview: false,
  coldMiss: false,
  goalLabel: null,
};

const COLD_MISS: CheckedTry = { ...COUNTED_TRY, coldMiss: true };

function run(...actions: PracticeCardAction[]): PracticeCardState {
  return actions.reduce(practiceCardReducer, initialPracticeCardState(NOW));
}

function checkedAction(
  overrides: Partial<Extract<PracticeCardAction, { type: "checked" }>> = {},
): PracticeCardAction {
  return {
    type: "checked",
    checked: COUNTED_TRY,
    now: NOW,
    preview: SCHEDULE,
    saveNow: NOW,
    ...overrides,
  };
}

describe("practiceCardReducer", () => {
  it.each([
    [true, "shown"],
    [false, "off"],
  ] as const)(
    "settles the stale cue on the first keystroke (stale: %s)",
    (staleNow, cue) => {
      const typed = run({ type: "typed", answer: "T", staleNow });
      expect(typed.staleCue).toBe(cue);
      // Later keystrokes don't change it, whatever staleness says by then.
      const later = practiceCardReducer(typed, {
        type: "typed",
        answer: "Th",
        staleNow: !staleNow,
      });
      expect(later.staleCue).toBe(cue);
      expect(later.answer).toBe("Th");
    },
  );

  it("leaves the stale cue pending when the answer is filled in", () => {
    expect(run({ type: "filled", answer: "The Lord" }).staleCue).toBe(
      "pending",
    );
  });

  it("shows the preview until a save returns a schedule", () => {
    const saved = { ...SCHEDULE, intervalDays: 9 };
    expect(run(checkedAction(), { type: "saved" }).nextSchedule).toBe(SCHEDULE);
    expect(
      run(checkedAction(), { type: "saved", schedule: saved }).nextSchedule,
    ).toBe(saved);
  });

  it("keeps the save error until a save goes through", () => {
    const failed = run(checkedAction(), { type: "saveFailed" });
    expect(failed.saveError).toBe(REFRESH_SAVE_ERROR);
    expect(practiceCardReducer(failed, { type: "saved" }).saveError).toBe(null);
  });

  it("keeps a try's save time for a retry until the save goes through", () => {
    const failedCheck = run(checkedAction(), { type: "saveFailed" });
    expect(failedCheck.saveNow).toBe(NOW);
    const failedRead = run(
      { type: "readStarted", now: NOW, saveNow: NOW + 1 },
      { type: "saveFailed" },
    );
    expect(failedRead.saveNow).toBe(NOW + 1);
    expect(practiceCardReducer(failedRead, { type: "saved" }).saveNow).toBe(
      null,
    );
  });

  it("clears the try on reset but remembers what counted and what was held", () => {
    const state = run(
      { type: "typed", answer: "nope", staleNow: false },
      checkedAction(),
      { type: "held", preview: SCHEDULE },
      { type: "saved", counted: true },
      { type: "reset" },
    );
    expect(state).toMatchObject({
      answer: "",
      checked: null,
      saveError: null,
      nextSchedule: null,
      saveNow: null,
      staleCue: "off",
      heldMissPreview: SCHEDULE,
      countedToday: true,
    });
  });

  it("counts the card once a held miss is applied on the way out", () => {
    expect(run({ type: "heldApplied" }).countedToday).toBe(true);
  });
});

function viewInput(
  overrides: Partial<PracticeCardViewInput> = {},
): PracticeCardViewInput {
  return {
    state: initialPracticeCardState(NOW),
    refresher: { kind: null, phase: "off", isOpen: false, firstLetters: false },
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    wordCount: 10,
    hintStage: "hidden",
    locked: false,
    reviewed: false,
    nextStep: "Next review Thu",
    composite: false,
    refresherCard: true,
    showScheduleOutcome: true,
    practiceOnly: false,
    advancesOnContinue: true,
    offerRefresher: true,
    textReady: true,
    stale: false,
    checkedQuality: null,
    checkedAccuracy: 0,
    submitPending: false,
    ...overrides,
  };
}

describe("practiceCardView", () => {
  it("counts a due review typed from memory", () => {
    const view = practiceCardView(viewInput());
    expect(view.countedFromMemory).toBe(true);
    expect(view.promptLine).toBe("Type the verse from memory");
  });

  it("checks only a typed answer on loaded text, and not once reviewed", () => {
    const typed = run({ type: "typed", answer: "The Lord", staleNow: false });
    expect(practiceCardView(viewInput({ state: typed })).canCheckAnswer).toBe(
      true,
    );
    expect(practiceCardView(viewInput()).canCheckAnswer).toBe(false);
    expect(
      practiceCardView(viewInput({ state: typed, textReady: false }))
        .canCheckAnswer,
    ).toBe(false);
    const reviewed = practiceCardView(
      viewInput({ state: typed, reviewed: true }),
    );
    expect(reviewed.canCheckAnswer).toBe(false);
    expect(reviewed.showReviewed).toBe(true);
    expect(reviewed.promptLine).toBe("Done for today");
  });

  it("holds a checked cold miss: the refresher offer, its date, and Continue", () => {
    const view = practiceCardView(
      viewInput({
        state: run(checkedAction({ checked: COLD_MISS })),
        checkedQuality: "close",
        checkedAccuracy: 70,
      }),
    );
    expect(view.showHeldOffer).toBe(true);
    expect(view.barSchedule).toBe(SCHEDULE);
    expect(view.dateOnlyClosing).toBe(nextReviewResultLine(SCHEDULE, NOW));
    expect(view.resultAction).toBe("continue");
  });

  it("offers no refresher for a miss that was counted, not held", () => {
    // Not due, or this card already counted a try today.
    const view = practiceCardView(
      viewInput({
        state: run(checkedAction()),
        checkedQuality: "close",
        checkedAccuracy: 70,
      }),
    );
    expect(view.showHeldOffer).toBe(false);
    expect(view.dateOnlyClosing).toBe(null);
    expect(view.resultAction).toBe("continue");
  });

  it("doesn't hold a pass", () => {
    const view = practiceCardView(
      viewInput({
        state: run(checkedAction()),
        checkedQuality: "exact",
        checkedAccuracy: 100,
      }),
    );
    expect(view.showHeldOffer).toBe(false);
    expect(view.barSchedule).toBe(null);
  });

  it("labels the result button Saving…, then Try again after a failed save", () => {
    const checked = run({ type: "submitting", kind: "grade" }, checkedAction());
    expect(
      practiceCardView(viewInput({ state: checked, submitPending: true }))
        .resultAction,
    ).toBe("saving");
    const failed = practiceCardView(
      viewInput({
        state: practiceCardReducer(checked, { type: "saveFailed" }),
        submitPending: false,
      }),
    );
    expect(failed.resultAction).toBe("try-again");
    expect(failed.showTryAnother).toBe(false);
  });

  it("offers Refresh it first only before a try on a stale Memorized card", () => {
    expect(practiceCardView(viewInput({ stale: true })).showStaleCue).toBe(
      true,
    );
    const learning = practiceCardView(
      viewInput({ stale: true, status: "learning", learnStage: 1 }),
    );
    expect(learning.showRefresherLink).toBe(false);
    expect(learning.showStaleCue).toBe(false);
    const typedFresh = run({ type: "typed", answer: "T", staleNow: false });
    expect(
      practiceCardView(viewInput({ state: typedFresh, stale: true }))
        .showStaleCue,
    ).toBe(false);
  });

  it("keeps the step label from Check while the bar shows the banked rep", () => {
    const state = run(
      checkedAction({
        checked: { ...COUNTED_TRY, goalLabel: "First letters · 1 of 3 today" },
      }),
    );
    const view = practiceCardView(
      viewInput({ state, status: "learning", learnStage: 1, stageReps: 2 }),
    );
    expect(view.sessionGoalLabel).toBe("First letters · 1 of 3 today");
    expect(view.liveGoalLabel).not.toBe(view.sessionGoalLabel);
  });

  it("shows a Practice more card no journey bar or today count", () => {
    const view = practiceCardView(
      viewInput({ practiceOnly: true, status: "learning", learnStage: 1 }),
    );
    expect(view.practiceMore).toBe(true);
    expect(view.showJourneyBar).toBe(false);
    expect(view.sessionGoalLabel).toBe(null);
  });

  it("shows the after-miss refresher's counted result on the journey bar", () => {
    const view = practiceCardView(
      viewInput({
        state: run(checkedAction()),
        refresher: {
          kind: "after-miss",
          phase: "step2",
          isOpen: true,
          firstLetters: false,
        },
        checkedQuality: "close",
        checkedAccuracy: 70,
      }),
    );
    expect(view.afterMissCountedResult).toBe(true);
    expect(view.showJourneyBar).toBe(true);
    expect(view.showHeldOffer).toBe(false);
    expect(view.showTryAnother).toBe(true);
  });
});
