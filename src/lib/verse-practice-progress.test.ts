import { describe, expect, it } from "vitest";

import { MAX_LEARN_STAGE, type MemoryStatus } from "./memory-scheduler";
import {
  normalizeReps,
  normalizeStageIndex,
  normalizeStatus,
} from "./verse-practice-progress";

describe("verse practice progress", () => {
  it("falls back to Read, no reps, and learning for invalid input", () => {
    expect(normalizeStageIndex(Number.NaN)).toBe(0);
    expect(normalizeReps(-4)).toBe(0);
    expect(normalizeStatus("unknown" as MemoryStatus)).toBe("learning");
    expect(normalizeStatus(undefined)).toBe("learning");
  });

  it("clamps a too-high stage, floors fractional reps, and keeps a valid status", () => {
    expect(normalizeStageIndex(99)).toBe(MAX_LEARN_STAGE);
    expect(normalizeReps(2.9)).toBe(2);
    expect(normalizeStatus("mastered")).toBe("mastered");
  });
});
