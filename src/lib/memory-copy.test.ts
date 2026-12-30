import { describe, expect, it } from "vitest";

import {
  passageStepLine,
  refresherHeader,
  stepAction,
  stepLadderDay,
  stepShortLabel,
  todayStepParts,
} from "./memory-copy";

describe("stepShortLabel", () => {
  it("names each learning step", () => {
    expect([0, 1, 2, 3].map(stepShortLabel)).toEqual([
      "Read",
      "First letters",
      "Fill in the blanks",
      "From memory",
    ]);
  });

  it("clamps out-of-range and non-integer stages", () => {
    expect(stepShortLabel(-1)).toBe("Read");
    expect(stepShortLabel(9)).toBe("From memory");
    expect(stepShortLabel(1.7)).toBe("First letters");
    expect(stepShortLabel(Number.NaN)).toBe("Read");
  });
});

describe("stepLadderDay", () => {
  it("puts Read and First letters on day 1, then one step a day", () => {
    expect([0, 1, 2, 3].map(stepLadderDay)).toEqual([1, 1, 2, 3]);
  });

  it("clamps out-of-range stages to the first and last day", () => {
    expect(stepLadderDay(-2)).toBe(1);
    expect(stepLadderDay(7)).toBe(3);
  });

  it("drives the step action, so Read and First letters share one", () => {
    expect(stepAction(1)).toBe(stepAction(0));
    expect(stepAction(2)).not.toBe(stepAction(1));
  });
});

describe("passageStepLine", () => {
  it("says them for several verses and it for one on day 1", () => {
    expect(passageStepLine(0, "verses 5–6", true)).toBe(
      "Read verses 5–6, then type them with first letters",
    );
    expect(passageStepLine(1, "verse 3", false)).toBe(
      "Read verse 3, then type it with first letters",
    );
  });

  it("names the later steps around the verses", () => {
    expect(passageStepLine(2, "verses 1–2", true)).toBe(
      "Fill in the blanks for verses 1–2",
    );
    expect(passageStepLine(3, "verse 7", false)).toBe(
      "Say verse 7 from memory",
    );
  });
});

describe("todayStepParts", () => {
  it("lowercases the line and ends it as a sentence after Today:", () => {
    expect(todayStepParts("Fill in the blanks for verses 1–2")).toEqual({
      lead: "Today:",
      rest: "fill in the blanks for verses 1–2.",
    });
  });
});

describe("refresherHeader", () => {
  it("counts two steps by default, ending on From memory", () => {
    expect(refresherHeader(1)).toBe("Refresh · First letters · 1 of 2");
    expect(refresherHeader(2)).toBe("Refresh · From memory · 2 of 2");
  });

  it("counts three steps once the every-word First letters step appears", () => {
    expect(refresherHeader(1, 3)).toBe("Refresh · First letters · 1 of 3");
    expect(refresherHeader(2, 3)).toBe("Refresh · First letters · 2 of 3");
    expect(refresherHeader(3, 3)).toBe("Refresh · From memory · 3 of 3");
  });
});
