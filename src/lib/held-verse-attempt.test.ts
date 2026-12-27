import { describe, expect, it } from "vitest";

import { LEARN_PROGRESS_ACCURACY } from "./memory-scheduler";
import { isHoldableColdMiss } from "./held-verse-attempt";

describe("isHoldableColdMiss", () => {
  const base = {
    reviewPhase: true,
    due: true,
    accuracy: 70,
    passAccuracy: LEARN_PROGRESS_ACCURACY,
    refresherOpen: false,
    countedToday: false,
  };

  it("holds a due Memorized miss and not a pass", () => {
    expect(isHoldableColdMiss(base)).toBe(true);
    expect(isHoldableColdMiss({ ...base, accuracy: 84 })).toBe(true);
    expect(isHoldableColdMiss({ ...base, accuracy: 85 })).toBe(false);
    expect(isHoldableColdMiss({ ...base, reviewPhase: false })).toBe(false);
    expect(isHoldableColdMiss({ ...base, due: false })).toBe(false);
    expect(isHoldableColdMiss({ ...base, countedToday: true })).toBe(false);
  });

  it("does not hold a pre-try refresher, so backing out counts nothing", () => {
    expect(isHoldableColdMiss({ ...base, refresherOpen: true })).toBe(false);
  });
});
