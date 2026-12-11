import { describe, expect, it } from "vitest";

import type { Id } from "../../../convex/_generated/dataModel";
import {
  packLearningSessionVerses,
  packReviewSession,
  type PackSessionMember,
} from "./pack-session-verses";

const PACK_ID = "packs:1" as Id<"packs">;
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

describe("packReviewSession", () => {
  it("returns sorted due verses individually when unified review is off", () => {
    const session = packReviewSession({
      packId: PACK_ID,
      packName: "Psalm 23",
      unifiedReviewEnabled: false,
      members: [
        member({ startVerse: 4, isDue: true }),
        member({ startVerse: 2, isDue: false, dueAt: NOW + DAY_MS }),
        member({ startVerse: 1, isDue: true }),
      ],
      now: NOW,
    });

    expect(session.unifiedBlocked).toBe(false);
    expect(session.dueCount).toBe(2);
    expect(session.verses.map((v) => v.reference.startVerse)).toEqual([1, 4]);
    expect(session.verses.every((v) => v.composite === undefined)).toBe(true);
  });

  it("builds one composite card with the conservative canonical schedule when unified review is ready", () => {
    const v1 = member({
      startVerse: 1,
      intervalDays: 10,
      ease: 2.6,
      dueAt: NOW - DAY_MS,
      isDue: true,
    });
    const v2 = member({
      startVerse: 2,
      intervalDays: 3,
      ease: 1.9,
      dueAt: NOW - 5000,
      isDue: true,
    });

    const session = packReviewSession({
      packId: PACK_ID,
      packName: "Psalm 23",
      unifiedReviewEnabled: true,
      members: [v1, v2],
      now: NOW,
    });

    expect(session.unifiedBlocked).toBe(false);
    expect(session.dueCount).toBe(1);
    expect(session.verses).toHaveLength(1);
    expect(session.verses[0]?.intervalDays).toBe(3);
    expect(session.verses[0]?.ease).toBe(1.9);
    expect(session.verses[0]?.composite).toMatchObject({
      packId: PACK_ID,
      packName: "Psalm 23",
      members: [
        { book: "Psalms", chapter: 23, startVerse: 1, endVerse: 1 },
        { book: "Psalms", chapter: 23, startVerse: 2, endVerse: 2 },
      ],
    });
  });

  it("blocks unified review without falling back to per-verse cards when any member is not memorized", () => {
    const session = packReviewSession({
      packId: PACK_ID,
      packName: "Psalm 23",
      unifiedReviewEnabled: true,
      members: [
        member({ startVerse: 1, status: "reviewing", isDue: true }),
        member({
          startVerse: 2,
          status: "learning",
          learnStage: 2,
          isDue: false,
        }),
      ],
      now: NOW,
    });

    expect(session).toEqual({
      verses: [],
      dueCount: 0,
      unifiedBlocked: true,
    });
  });

  it("returns empty without blocking when unified review is ready but no member is due", () => {
    const session = packReviewSession({
      packId: PACK_ID,
      packName: "Psalm 23",
      unifiedReviewEnabled: true,
      members: [
        member({ startVerse: 1, isDue: false, dueAt: NOW + DAY_MS }),
        member({ startVerse: 2, isDue: false, dueAt: NOW + DAY_MS }),
      ],
      now: NOW,
    });

    expect(session).toEqual({
      verses: [],
      dueCount: 0,
      unifiedBlocked: false,
    });
  });

  it("marks unified review blocked when the pack has no members", () => {
    const session = packReviewSession({
      packId: PACK_ID,
      packName: "Empty",
      unifiedReviewEnabled: true,
      members: [],
      now: NOW,
    });

    expect(session).toEqual({
      verses: [],
      dueCount: 0,
      unifiedBlocked: true,
    });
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
