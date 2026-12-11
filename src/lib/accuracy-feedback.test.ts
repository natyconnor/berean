import { describe, expect, it } from "vitest";

import { accuracyBand } from "./accuracy-feedback";

describe("accuracyBand", () => {
  it("trusts the grader's exact verdict over the percentage", () => {
    expect(accuracyBand(100, true)).toBe("exact");
    expect(accuracyBand(97, true)).toBe("exact");
  });

  it("splits the rest on the scheduler's thresholds", () => {
    expect(accuracyBand(99, false)).toBe("pass");
    expect(accuracyBand(85, false)).toBe("pass");
    expect(accuracyBand(84, false)).toBe("close");
    expect(accuracyBand(60, false)).toBe("close");
    expect(accuracyBand(59, false)).toBe("miss");
    expect(accuracyBand(0, false)).toBe("miss");
  });
});
