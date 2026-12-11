import { describe, expect, it } from "vitest";

import {
  initialSchedule,
  MAX_LEARN_STAGE,
  requiredRepsFor,
  scheduleNext,
  type MemoryStatus,
} from "./memory-scheduler";
import {
  normalizeVerseProgress,
  predictLearning,
  type VerseAttemptQuality,
} from "./verse-practice-progress";

const NOW = 1_700_000_000_000;

describe("normalizeVerseProgress", () => {
  it("falls back to Read, no reps, and learning for invalid input", () => {
    expect(
      normalizeVerseProgress({
        learnStage: Number.NaN,
        stageReps: -4,
        status: "unknown" as MemoryStatus,
      }),
    ).toEqual({
      learnStage: 0,
      stageReps: 0,
      status: "learning",
    });
  });

  it("clamps a too-high stage and floors fractional reps", () => {
    expect(
      normalizeVerseProgress({
        learnStage: 99,
        stageReps: 2.9,
        status: "mastered",
        dueAt: NOW,
      }),
    ).toEqual({
      learnStage: MAX_LEARN_STAGE,
      stageReps: 2,
      status: "mastered",
      dueAt: NOW,
    });
  });
});

type ParityCase = {
  label: string;
  stage: number;
  reps: number;
  quality: VerseAttemptQuality;
  accuracy: number;
  wordCount?: number;
};

const LAST_REP = (stage: number) => requiredRepsFor(stage, 15) - 1;

const PARITY_CASES: ParityCase[] = [
  {
    label: "Read clears straight into First letters",
    stage: 0,
    reps: 0,
    quality: "exact",
    accuracy: 100,
  },
  {
    label: "a 90% First letters try banks a rep",
    stage: 1,
    reps: 0,
    quality: "close",
    accuracy: 90,
    wordCount: 15,
  },
  {
    label: "First letters' last rep clears into the blanks, soft-locked",
    stage: 1,
    reps: LAST_REP(1),
    quality: "exact",
    accuracy: 100,
    wordCount: 15,
  },
  {
    label: "the blanks' last rep clears into From memory, soft-locked",
    stage: 2,
    reps: LAST_REP(2),
    quality: "exact",
    accuracy: 100,
    wordCount: 15,
  },
  {
    label: "a 92% From memory last rep holds instead of graduating",
    stage: MAX_LEARN_STAGE,
    reps: LAST_REP(MAX_LEARN_STAGE),
    quality: "close",
    accuracy: 92,
    wordCount: 15,
  },
  {
    label: "a perfect From memory last rep graduates",
    stage: MAX_LEARN_STAGE,
    reps: LAST_REP(MAX_LEARN_STAGE),
    quality: "exact",
    accuracy: 100,
    wordCount: 15,
  },
  {
    label: "a miss with reps banked loses a rep",
    stage: 2,
    reps: 1,
    quality: "off",
    accuracy: 40,
  },
  {
    label: "a miss with no reps drops a stage",
    stage: 2,
    reps: 0,
    quality: "off",
    accuracy: 40,
  },
  {
    label: "a miss on Read stays on Read",
    stage: 0,
    reps: 0,
    quality: "off",
    accuracy: 40,
  },
  {
    label: "a 75% close try holds stage and reps",
    stage: 1,
    reps: 1,
    quality: "close",
    accuracy: 75,
  },
];

describe("predictLearning", () => {
  it.each(PARITY_CASES)(
    "agrees with scheduleNext when $label",
    ({ stage, reps, quality, accuracy, wordCount }) => {
      const status: MemoryStatus = "learning";
      const predicted = predictLearning(
        stage,
        reps,
        quality,
        accuracy,
        wordCount,
        status,
        NOW,
      );
      const scheduled = scheduleNext(
        {
          ...initialSchedule(NOW),
          status,
          learnStage: stage,
          stageReps: reps,
        },
        { quality, accuracy, mode: "learn", wordCount, now: NOW },
      );

      expect({
        status: predicted.status,
        learnStage: predicted.learnStage,
        stageReps: predicted.stageReps,
        dueLater: (predicted.dueAt ?? NOW) > NOW,
      }).toEqual({
        status: scheduled.status,
        learnStage: scheduled.learnStage,
        stageReps: scheduled.stageReps,
        dueLater: scheduled.dueAt > NOW,
      });
    },
  );
});
