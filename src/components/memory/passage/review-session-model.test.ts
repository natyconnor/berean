import { describe, expect, it } from "vitest";

import { passageView } from "@/test/fixtures";

import { withCountedTries, withPracticeTry } from "./review-session-model";

const REFERENCE = {
  book: "Psalms",
  chapter: 23,
  startVerse: 1,
  endVerse: 2,
};
const SAVED_VIEW = passageView([], { status: "reviewing", dueAt: 1_000 });

function row(accuracy: number, extra = {}) {
  return {
    reference: REFERENCE,
    label: "Psalm 23",
    accuracy,
    offerPractice: false,
    ...extra,
  };
}

function counted(accuracies: number[], refresherUsed = false) {
  return withCountedTries(
    null,
    { accuracies, view: SAVED_VIEW, refresherUsed },
    "Psalm 23",
    REFERENCE,
  );
}

describe("withCountedTries", () => {
  it("records a try with the date and status its save returned", () => {
    expect(counted([94])).toEqual({
      attempts: [row(94)],
      dueAt: 1_000,
      status: "reviewing",
    });
  });

  it("notes the refresher on the From memory try, not the replaced miss", () => {
    expect(counted([65, 100], true).attempts).toEqual([
      row(65),
      row(100, { refresherUsed: true }),
    ]);
  });

  it("still keeps the new date when the passage has no reference", () => {
    expect(
      withCountedTries(
        null,
        { accuracies: [94], view: SAVED_VIEW, refresherUsed: false },
        "Psalm 23",
        undefined,
      ),
    ).toEqual({ attempts: [], dueAt: 1_000, status: "reviewing" });
  });
});

describe("withPracticeTry", () => {
  it("adds a display-only row and leaves the schedule alone", () => {
    expect(withPracticeTry(counted([65]), 100, "Psalm 23", REFERENCE)).toEqual({
      attempts: [row(65), row(100, { displayOnly: true })],
      dueAt: 1_000,
      status: "reviewing",
    });
  });

  it("adds nothing before a counted try", () => {
    expect(withPracticeTry(null, 100, "Psalm 23", REFERENCE)).toBeNull();
  });
});
