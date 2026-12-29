import { describe, expect, it } from "vitest";

import { packGoal, passageGoal } from "@/test/fixtures";
import type { VerseGoalCard } from "./memory-goals";
import { goalStatusLine, searchGoals } from "./memory-verses-drawer";
import { DAY_MS } from "./memory-scheduler";

const NOW = Date.UTC(2026, 9, 9, 18, 0, 0);
const TZ = "UTC";

const passage = (extra: Parameters<typeof passageGoal>[1] = {}) =>
  passageGoal(NOW, { lastPracticedAt: NOW - 2 * 60 * 60 * 1000, ...extra });

const pack = (extra: Parameters<typeof packGoal>[1] = {}) =>
  packGoal(NOW, {
    memberLabels: ["Luke 9:23–24", "Matthew 6:33", "Romans 12:2"],
    ...extra,
  });

function verse(overrides: Partial<VerseGoalCard> = {}): VerseGoalCard {
  return {
    kind: "verse",
    verseRefId: "rom828",
    title: "Romans 8:28",
    book: "Romans",
    chapter: 8,
    startVerse: 28,
    endVerse: 28,
    status: "learning",
    learnStage: 2,
    intervalDays: 0,
    masteryFraction: 0,
    hasWorkToday: true,
    nextDueAt: NOW - 1000,
    createdAt: NOW - 3 * DAY_MS,
    lastActivityAt: NOW - 3 * DAY_MS,
    lastPracticedAt: null,
    ...overrides,
  };
}

describe("goalStatusLine", () => {
  it("describes each kind in plain words", () => {
    expect(goalStatusLine(passage(), NOW, TZ)).toBe(
      "Passage · 4 of 11 learned · practiced today",
    );
    expect(
      goalStatusLine(
        passage({ lastPracticedAt: null, createdAt: NOW - DAY_MS }),
        NOW,
        TZ,
      ),
    ).toBe("Passage · 4 of 11 learned · added yesterday");
    expect(goalStatusLine(pack(), NOW, TZ)).toBe(
      "Pack · 5 of 9 learned · mastery 22%",
    );
    expect(goalStatusLine(pack({ learned: 0 }), NOW, TZ)).toBe(
      "Pack · 0 of 9 learned",
    );
    expect(goalStatusLine(verse(), NOW, TZ)).toBe(
      "Verse · Learning · Fill in the blanks",
    );
  });
});

describe("searchGoals", () => {
  const goals = [passage(), pack(), verse()];

  it("matches titles and pack members", () => {
    expect(searchGoals(goals, "psalm").map((hit) => hit.goal.title)).toEqual([
      "Psalm 16",
    ]);
    expect(searchGoals(goals, "romans 12")).toEqual([
      { goal: goals[1], matchedMember: "Romans 12:2" },
    ]);
  });

  it("treats a hyphen like the en dash in references", () => {
    expect(searchGoals(goals, "luke 9:23-24")).toEqual([
      { goal: goals[1], matchedMember: "Luke 9:23–24" },
    ]);
  });

  it("returns nothing for an empty query", () => {
    expect(searchGoals(goals, "   ")).toEqual([]);
  });
});
