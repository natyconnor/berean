import { describe, expect, it } from "vitest";

import { DAY_MS } from "@/lib/memory-scheduler";
import type { PassagePiece } from "@/lib/passage-pieces";
import type {
  PassageSessionPhase,
  PassageSessionState,
} from "@/lib/passage-session";

import {
  INITIAL_LEARN_SESSION,
  isRefreshable,
  learnPhaseLabel,
  learnResult,
  learnScreen,
  learnSessionReducer,
  warmupStarts,
  type LearnSessionAction,
  type LearnSessionState,
} from "./learn-session-model";
import type { PassageRecall } from "./passage-recalls";

const NOW = 1_700_000_000_000;
/** The reducer only carries the held card along, so its contents don't matter. */
const HELD = { title: "Psalm 23:1–2" } as unknown as PassageRecall;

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

function session(
  phase: PassageSessionPhase,
  pieces: PassagePiece[],
): PassageSessionState {
  return { phase, pieces, addsOnDay: 0, now: NOW, tzOffsetMinutes: 0 };
}

function run(...actions: LearnSessionAction[]): LearnSessionState {
  return actions.reduce(learnSessionReducer, INITIAL_LEARN_SESSION);
}

const learnedPair = [
  piece(0, "attached", { learnStage: 3, dueAt: NOW + DAY_MS }),
  piece(1, "attached", { learnStage: 2, dueAt: NOW + DAY_MS }),
];

describe("learnSessionReducer", () => {
  it("holds the checked card until Continue, through a refresher", () => {
    const missed = run({
      type: "graded",
      held: HELD,
      result: { kind: "refresher-offer" },
    });
    expect(missed.held).toBe(HELD);

    const refreshing = learnSessionReducer(missed, { type: "resultCleared" });
    expect(refreshing).toMatchObject({ held: HELD, result: null });

    const refreshed = learnSessionReducer(refreshing, {
      type: "refresherGraded",
      result: { kind: "practice", passedWarmup: false },
    });
    expect(refreshed).toMatchObject({
      held: HELD,
      result: { kind: "practice", passedWarmup: false },
    });

    expect(
      learnSessionReducer(refreshed, { type: "continued", phase: "frontier" }),
    ).toMatchObject({ held: null, result: null });
  });

  it.each([
    ["rope", "beginning"],
    ["stall-repair", "beginning"],
    ["frontier", "rehearsal"],
  ] as const)(
    "on Continue into %s, the warm-up start is %s",
    (phase, ropeStart) => {
      expect(
        run(
          { type: "ropeStartChosen", start: "beginning" },
          { type: "continued", phase },
        ).ropeStart,
      ).toBe(ropeStart);
    },
  );

  it.each([
    ["section", "section-complete", "section"],
    ["section", "stall-repair", null],
    ["connect", "connect", "connect"],
    ["connect", "section-complete", null],
  ] as const)(
    "a chosen %s recital, continued into %s, becomes %s",
    (reciting, phase, kept) => {
      expect(
        run({ type: "reciteChosen", reciting }, { type: "continued", phase })
          .reciting,
      ).toBe(kept);
    },
  );

  it("starts a verse once: busy while saving, and ready again if it fails", () => {
    expect(run({ type: "starting" }).starting).toBe(true);
    const failed = run(
      { type: "reciteChosen", reciting: "section" },
      { type: "starting" },
      { type: "startFailed" },
    );
    expect(failed).toMatchObject({ starting: false, reciting: "section" });
    expect(
      run(
        { type: "ropeStartChosen", start: "section" },
        { type: "starting" },
        { type: "started" },
      ),
    ).toEqual(INITIAL_LEARN_SESSION);
  });
});

describe("isRefreshable", () => {
  it("covers only the warm-up and a chosen section recital", () => {
    expect(isRefreshable("rope", null)).toBe(true);
    expect(isRefreshable("section-complete", "section")).toBe(true);
    expect(isRefreshable("section-complete", null)).toBe(false);
    expect(isRefreshable("connect", "connect")).toBe(false);
    expect(isRefreshable("frontier", null)).toBe(false);
    expect(isRefreshable("stall-repair", null)).toBe(false);
  });
});

describe("learnResult", () => {
  const next = session("offer-introduce", [
    piece(0, "solid"),
    piece(1, "unreached"),
  ]);

  it("offers a refresher under 85% on the warm-up, and not from 85%", () => {
    const at = (accuracy: number) =>
      learnResult({ phase: "rope", reciting: null, accuracy, next });
    expect(at(84)).toEqual({ kind: "refresher-offer" });
    expect(at(85)).toBeNull();
  });

  it("offers none on a missed new verse", () => {
    expect(
      learnResult({ phase: "frontier", reciting: null, accuracy: 10, next }),
    ).toBeNull();
  });

  it("names the next new verse after a quick fix, passed or missed", () => {
    const at = (accuracy: number) =>
      learnResult({ phase: "stall-repair", reciting: null, accuracy, next });
    expect(at(85)).toEqual({
      kind: "repair",
      line: "Nice, now on to verse 2.",
    });
    expect(at(84)).toEqual({
      kind: "repair",
      line: "You still need some work on that one, but let's move on to verse 2",
    });
  });
});

describe("learnScreen", () => {
  const idle = { held: null, reciting: null };
  const started = [piece(0, "solid"), piece(1, "unreached")];

  it("starts a new passage's first verse, then offers each next one", () => {
    expect(
      learnScreen(session("offer-introduce", [piece(0, "unreached")]), idle),
    ).toBe("first-verse");
    expect(learnScreen(session("offer-introduce", started), idle)).toBe(
      "next-verse",
    );
  });

  it("keeps a checked card up, whatever the passage moved on to", () => {
    for (const phase of ["offer-introduce", "frontier-locked"] as const) {
      expect(
        learnScreen(session(phase, started), { held: HELD, reciting: null }),
      ).toBe("recall");
    }
  });

  it.each([
    ["section-complete", "section"],
    ["connect", "connect"],
  ] as const)(
    "shows %s's panel until its recital is chosen",
    (phase, panel) => {
      const state = session(phase, learnedPair);
      expect(learnScreen(state, idle)).toBe(panel);
      expect(learnScreen(state, { held: null, reciting: panel })).toBe(
        "recall",
      );
    },
  );

  it("is done for today when nothing is due or no adds are left", () => {
    expect(learnScreen(session("frontier-locked", learnedPair), idle)).toBe(
      "done-today",
    );
    expect(learnScreen(session("budget-exhausted", started), idle)).toBe(
      "done-today",
    );
  });
});

describe("learnPhaseLabel", () => {
  it("names a new verse's learn stage, and any other step by its phase", () => {
    const due = [piece(0, "learning", { learnStage: 1, dueAt: NOW })];
    expect(learnPhaseLabel(session("frontier", due))).toBe("First letters");
    expect(learnPhaseLabel(session("rope", learnedPair))).toBe("Warm up");
  });
});

describe("warmupStarts", () => {
  const solid = (index: number, sectionIndex: number) =>
    piece(index, "solid", { sectionIndex });

  it("offers a start only when it reaches back past the usual one", () => {
    // The usual warm-up is the last three pieces.
    expect(warmupStarts([solid(0, 0), solid(1, 0)], undefined)).toEqual({
      section: false,
      beginning: false,
    });
    expect(
      warmupStarts([solid(0, 0), solid(1, 1), solid(2, 1)], undefined),
    ).toEqual({ section: false, beginning: true });
    expect(
      warmupStarts(
        [solid(0, 0), solid(1, 1), solid(2, 1), solid(3, 1), solid(4, 1)],
        undefined,
      ),
    ).toEqual({ section: true, beginning: true });
  });
});
