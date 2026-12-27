import { describe, expect, it } from "vitest";

import { alreadyHeartedLeadIn } from "./hearted-span-copy";

describe("alreadyHeartedLeadIn", () => {
  it("treats unknown and new as hearted-only", () => {
    expect(alreadyHeartedLeadIn()).toBe("You've already hearted");
    expect(alreadyHeartedLeadIn("new")).toBe("You've already hearted");
  });

  it("names learning, reviewing, and mastered distinctly", () => {
    expect(alreadyHeartedLeadIn("learning")).toBe(
      "You've already started learning",
    );
    expect(alreadyHeartedLeadIn("reviewing")).toBe("You've already memorized");
    expect(alreadyHeartedLeadIn("mastered")).toBe("You've already mastered");
  });
});
