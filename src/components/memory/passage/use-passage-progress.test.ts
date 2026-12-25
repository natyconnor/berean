import { describe, expect, it } from "vitest";

import { getSessionNow } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import type { PassagePiece } from "@/lib/passage-pieces";
import { passageView } from "@/test/fixtures";

import {
  initialPassageProgress,
  passageProgressReducer,
  type PassageProgress,
  type PassageProgressAction,
} from "./use-passage-progress";

const NOW = getSessionNow();

function piece(
  index: number,
  attachment: PassagePiece["attachment"],
  extra: Partial<PassagePiece> = {},
): PassagePiece {
  return {
    index,
    book: "Psalms",
    chapter: 23,
    startVerse: index + 1,
    endVerse: index + 1,
    sectionIndex: 0,
    attachment,
    learnStage: 0,
    stageReps: 0,
    ...extra,
  };
}

const LEARNING = passageView([piece(0, "learning", { dueAt: NOW })]);
/** The save that finishes the passage. */
const FINISHED = passageView([piece(0, "solid")], {
  status: "reviewing",
  dueAt: NOW + DAY_MS,
  needsCelebration: true,
});
const DUE_REVIEW = passageView([piece(0, "solid")], {
  status: "reviewing",
  dueAt: NOW - 1,
  shakyVerses: [{ chapter: 23, verse: 1 }],
});

function run(
  start: PassageProgress,
  ...actions: PassageProgressAction[]
): PassageProgress {
  return actions.reduce(passageProgressReducer, start);
}

function learned(
  from: PassageProgress,
  view: typeof LEARNING,
  held: boolean,
): PassageProgressAction {
  return { type: "learned", next: from.session, view, now: NOW, held };
}

describe("passageProgressReducer", () => {
  it("opens learning only for a passage still being learned", () => {
    expect(initialPassageProgress(LEARNING, NOW)).toMatchObject({
      learning: true,
      moment: null,
    });
    expect(initialPassageProgress(DUE_REVIEW, NOW)).toMatchObject({
      learning: false,
      dueAt: NOW - 1,
    });
  });

  it("owes the by-heart moment when an earlier session left before it", () => {
    const owed = initialPassageProgress(FINISHED, NOW);
    expect(owed.moment).toBe("owed");
    expect(run(owed, { type: "momentSeen" }).moment).toBeNull();
  });

  it("keeps Learn and the moment waiting until the learner continues", () => {
    const start = initialPassageProgress(LEARNING, NOW);
    const finished = run(start, learned(start, FINISHED, true));
    expect(finished).toMatchObject({
      status: "reviewing",
      learning: true,
      moment: "pending",
    });
    expect(run(finished, { type: "continued" })).toMatchObject({
      learning: false,
      moment: "showing",
    });
  });

  it.each([
    ["not due yet", NOW + DAY_MS, true],
    ["already due", NOW - 1, false],
  ])(
    "takes the saved due date when a try finds the passage Memorized and %s",
    (_label, dueAt, practiceOnly) => {
      const start = initialPassageProgress(LEARNING, NOW);
      expect(start.practiceOnly).toBe(false);
      const finished = run(
        start,
        learned(start, { ...FINISHED, dueAt, needsCelebration: false }, true),
        { type: "continued" },
      );
      expect(finished).toMatchObject({ learning: false, dueAt, practiceOnly });
    },
  );

  it("stays in Learn when continuing past a try that didn't finish it", () => {
    const start = initialPassageProgress(LEARNING, NOW);
    expect(
      run(start, learned(start, LEARNING, true), { type: "continued" }),
    ).toMatchObject({ status: "building", learning: true, moment: null });
  });

  it("takes the server's pieces and moves off a phase they no longer allow", () => {
    const start = initialPassageProgress(LEARNING, NOW);
    expect(start.session.phase).toBe("frontier");
    const locked = passageView([
      piece(0, "learning", { learnStage: 1, dueAt: NOW + DAY_MS }),
    ]);
    const { session } = run(start, learned(start, locked, true));
    expect(session.pieces).toBe(locked.pieces);
    expect(session.phase).toBe("frontier-locked");
  });

  it("adopts a started verse and clears its pending save", () => {
    const start = initialPassageProgress(
      passageView([piece(0, "unreached")]),
      NOW,
    );
    const { session } = run(start, {
      type: "introduced",
      next: {
        ...start.session,
        phase: "frontier",
        pendingMutation: { name: "introduceNext" },
      },
      view: { ...LEARNING, addsOnDay: 1, addDayKey: 5 },
      now: NOW,
    });
    expect(session).toMatchObject({
      phase: "frontier",
      pieces: LEARNING.pieces,
      addsOnDay: 1,
      addDayKey: 5,
    });
    expect(session.pendingMutation).toBeUndefined();
  });

  it("moves the due date and shaky verses on a counted review", () => {
    expect(
      run(initialPassageProgress(DUE_REVIEW, NOW), {
        type: "reviewed",
        view: { ...DUE_REVIEW, dueAt: NOW + DAY_MS, shakyVerses: [] },
        now: NOW,
      }),
    ).toMatchObject({ dueAt: NOW + DAY_MS, shakyVerses: [], moment: null });
  });

  it("changes only the shaky verses on a practice recital", () => {
    const start = initialPassageProgress(DUE_REVIEW, NOW);
    expect(
      run(start, {
        type: "practiced",
        view: {
          ...DUE_REVIEW,
          status: "mastered",
          dueAt: NOW + 9 * DAY_MS,
          shakyVerses: undefined,
        },
      }),
    ).toEqual({ ...start, shakyVerses: [] });
  });
});
