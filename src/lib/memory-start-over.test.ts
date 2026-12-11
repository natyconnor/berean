import { describe, expect, it } from "vitest";

import {
  bucketAccuracyAverages,
  bucketReviewCounts,
  computeStreak,
  overallAccuracy,
} from "./dashboard-buckets";
import {
  canStartOver,
  canStartOverPassage,
  hasLearningProgress,
} from "./memory-copy";
import { EASE_START, initialSchedule } from "./memory-scheduler";
import type { PassagePiece } from "./passage-pieces";
import {
  celebrationPendingPatch,
  needsCelebration,
} from "../../convex/lib/passageCelebration";
import {
  attemptsSinceStartOver,
  startOverPassagePatch,
  startOverPassagePieces,
  startOverPassageSession,
  startOverVersePatch,
} from "./memory-start-over";

const NOW = 1_700_000_000_000;
const DAY_MS = 86_400_000;

describe("startOverVersePatch", () => {
  it("resets to New/Read due now and clears lastReviewedAt", () => {
    const next = startOverVersePatch(NOW);
    expect(next).toMatchObject(initialSchedule(NOW));
    expect(next.lastReviewedAt).toBeUndefined();
    expect("lastReviewedAt" in next).toBe(true);
    expect(next.ease).toBe(EASE_START);
    expect(next.status).toBe("new");
    expect(next.learnStage).toBe(0);
    expect(next.stageReps).toBe(0);
    expect(next.dueAt).toBe(NOW);
  });
});

describe("attemptsSinceStartOver", () => {
  const older = { createdAt: NOW - 2 * DAY_MS, accuracy: 40 };
  const atReset = { createdAt: NOW, accuracy: 90 };
  const newer = { createdAt: NOW + 1_000, accuracy: 100 };

  it("keeps every try when the verse has never been reset", () => {
    expect(attemptsSinceStartOver([newer, older], undefined)).toEqual([
      newer,
      older,
    ]);
  });

  it("keeps tries at or after the reset and drops earlier ones", () => {
    expect(attemptsSinceStartOver([newer, atReset, older], NOW)).toEqual([
      newer,
      atReset,
    ]);
  });

  it("returns none when every try is from before the reset", () => {
    expect(attemptsSinceStartOver([older], NOW)).toEqual([]);
  });
});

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
    learnStage: attachment === "solid" ? 3 : 1,
    stageReps: 2,
    dueAt: NOW - DAY_MS,
    carriedOver: true,
    ...extra,
  };
}

describe("startOverPassagePatch", () => {
  it("resets every piece and puts the passage back to learning due now", () => {
    const other = piece(1, "unreached", {
      learnStage: 0,
      stageReps: 0,
      dueAt: undefined,
    });
    const next = startOverPassagePatch(
      [piece(0, "solid"), piece(1, "learning"), other],
      NOW,
    );

    expect(next.status).toBe("building");
    expect(next.dueAt).toBe(NOW);
    expect(next.startedOverAt).toBe(NOW);
    expect(next).toMatchObject({
      ease: EASE_START,
      intervalDays: 0,
      consecutiveCorrect: 0,
      lapses: 0,
      stageReps: 0,
      addsOnDay: 0,
    });
    expect(next.lastSessionAt).toBeUndefined();
    expect(next.addDayKey).toBeUndefined();
    expect(startOverPassagePieces([piece(0, "solid")])).toEqual([
      {
        ...piece(0, "solid"),
        attachment: "unreached",
        learnStage: 0,
        stageReps: 0,
        dueAt: undefined,
      },
    ]);
    expect(next.pieces.every((item) => item.attachment === "unreached")).toBe(
      true,
    );
    expect(startOverPassageSession()).toEqual({ addsOnDay: 0 });
  });

  it("forgets shaky verses, so tries before the reset never hint again", () => {
    const patch = startOverPassagePatch([piece(0, "solid")], NOW);
    expect(patch).toHaveProperty("shakyVerses", undefined);
  });

  it("clears celebration so a second finish can show the moment again", () => {
    const celebrated = {
      status: "reviewing" as const,
      celebratedAt: NOW - DAY_MS,
      celebrationPendingAt: NOW - 2 * DAY_MS,
    };
    const reset = {
      ...celebrated,
      ...startOverPassagePatch([piece(0, "solid")], NOW),
    };

    expect(reset.celebratedAt).toBeUndefined();
    expect(reset.celebrationPendingAt).toBeUndefined();
    expect("celebratedAt" in reset).toBe(true);
    expect("celebrationPendingAt" in reset).toBe(true);
    expect(needsCelebration(reset)).toBe(false);

    const pending = celebrationPendingPatch(reset, "reviewing", NOW + DAY_MS);
    expect(pending).toEqual({ celebrationPendingAt: NOW + DAY_MS });
    expect(needsCelebration({ ...reset, ...pending })).toBe(true);
  });
});

describe("Start over leaves Progress-page stats whole", () => {
  it("does not change streak, heatmap, or 30-day accuracy", () => {
    const logs = [
      { createdAt: NOW - 2 * DAY_MS, accuracy: 80, mode: "review", stage: 3 },
      { createdAt: NOW - DAY_MS, accuracy: 90, mode: "review", stage: 3 },
    ];
    const createdAts = logs.map((log) => log.createdAt);
    const heatmapBefore = bucketReviewCounts(createdAts, NOW, 30, "UTC");
    const trendBefore = bucketAccuracyAverages(logs, NOW, 30, "UTC");
    const streakBefore = computeStreak(heatmapBefore);
    const accuracyBefore = overallAccuracy(trendBefore);

    expect(attemptsSinceStartOver(logs, NOW)).toEqual([]);

    const heatmapAfter = bucketReviewCounts(createdAts, NOW, 30, "UTC");
    const trendAfter = bucketAccuracyAverages(logs, NOW, 30, "UTC");
    expect(heatmapAfter).toEqual(heatmapBefore);
    expect(trendAfter).toEqual(trendBefore);
    expect(computeStreak(heatmapAfter)).toEqual(streakBefore);
    expect(overallAccuracy(trendAfter)).toBe(accuracyBefore);
    expect(streakBefore.days).toBeGreaterThan(0);
    expect(accuracyBefore).toBe(85);
  });
});

describe("canStartOver and canStartOverPassage", () => {
  it.each([
    ["a new verse", { status: "new" as const, learnStage: 0 }, false],
    [
      "Read with nothing done",
      { status: "learning" as const, learnStage: 0, stageReps: 0 },
      false,
    ],
    ["a finished step", { status: "learning" as const, learnStage: 1 }, true],
    [
      "a banked rep",
      { status: "learning" as const, learnStage: 0, stageReps: 1 },
      true,
    ],
    [
      "a logged try",
      { status: "learning" as const, learnStage: 0, lastReviewedAt: 1 },
      true,
    ],
    [
      "a Memorized verse",
      { status: "reviewing" as const, learnStage: 3 },
      true,
    ],
    ["a Mastered verse", { status: "mastered" as const, learnStage: 3 }, true],
  ])("gates verse Start over for %s", (_label, progress, expected) => {
    expect(hasLearningProgress(progress)).toBe(expected);
    expect(canStartOver(progress)).toBe(expected);
  });

  it("hides verse Start over again right after a reset", () => {
    const reset = startOverVersePatch(NOW);
    expect(hasLearningProgress(reset)).toBe(false);
    expect(canStartOver(reset)).toBe(false);
  });

  const unreached = {
    attachment: "unreached" as const,
    learnStage: 0,
    stageReps: 0,
  };

  it.each([
    ["only unreached pieces", unreached, false],
    [
      "a learning piece with nothing done",
      { attachment: "learning" as const, learnStage: 0, stageReps: 0 },
      false,
    ],
    [
      "an attached piece",
      { ...unreached, attachment: "attached" as const },
      true,
    ],
    ["a solid piece", { ...unreached, attachment: "solid" as const }, true],
    ["a piece past Read", { ...unreached, learnStage: 1 }, true],
    ["a piece with a banked rep", { ...unreached, stageReps: 1 }, true],
  ])("gates passage Start over for %s", (_label, piece, expected) => {
    expect(canStartOverPassage([piece])).toBe(expected);
  });

  it("hides passage Start over again right after a reset", () => {
    const reset = startOverPassagePatch([piece(0, "solid")], NOW);
    expect(canStartOverPassage(reset.pieces)).toBe(false);
  });
});
