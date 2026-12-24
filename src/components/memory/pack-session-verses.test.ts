import { describe, expect, it } from "vitest";

import type { Id } from "../../../convex/_generated/dataModel";
import {
  packLearningSessionVerses,
  packReviewSessionVerses,
  type PackSessionMember,
} from "./pack-session-verses";

const NOW = 1_700_000_000_000;
const DAY_MS = 86_400_000;

function member(
  overrides: Partial<PackSessionMember> & { startVerse: number },
): PackSessionMember {
  return {
    verseRefId: `verseRefs:${overrides.startVerse}` as Id<"verseRefs">,
    book: "Psalms",
    chapter: 23,
    endVerse: overrides.startVerse,
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 4,
    consecutiveCorrect: 3,
    lapses: 0,
    dueAt: NOW - 1000,
    isDue: true,
    ...overrides,
  };
}

describe("packReviewSessionVerses", () => {
  it("returns only the due verses, in Bible order", () => {
    const verses = packReviewSessionVerses([
      member({ startVerse: 4, isDue: true }),
      member({ startVerse: 2, isDue: false, dueAt: NOW + DAY_MS }),
      member({ startVerse: 1, isDue: true }),
    ]);

    expect(verses.map((v) => v.reference.startVerse)).toEqual([1, 4]);
    expect(verses.every((v) => v.composite === undefined)).toBe(true);
  });
});

describe("packLearningSessionVerses", () => {
  it("paces up-next verses to open learning slots and sorts in canonical Bible order", () => {
    const verses = packLearningSessionVerses(
      [
        member({
          startVerse: 5,
          status: "learning",
          learnStage: 1,
          dueAt: NOW - 1,
          isDue: false,
        }),
        member({
          startVerse: 4,
          status: "new",
          learnStage: 0,
          dueAt: NOW,
          isDue: false,
        }),
        member({
          startVerse: 2,
          status: "new",
          learnStage: 0,
          dueAt: NOW,
          isDue: false,
        }),
        member({
          startVerse: 1,
          status: "new",
          learnStage: 0,
          dueAt: NOW,
          isDue: false,
        }),
      ],
      NOW,
    );

    // 1 active learning + 2 up-next slots filled in pack order (verses 4 and 2),
    // then sorted canonically (2, 4, 5) — verse 1 waits for a slot.
    expect(verses.map((v) => v.reference.startVerse)).toEqual([2, 4, 5]);
  });
});
