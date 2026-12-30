import { describe, expect, it } from "vitest";

import { packMember } from "@/test/fixtures";

import {
  packLearningSessionVerses,
  packReviewSessionVerses,
} from "./pack-session-verses";

const NOW = 1_700_000_000_000;

describe("packReviewSessionVerses", () => {
  it("returns only the due verses, in Bible order", () => {
    const verses = packReviewSessionVerses([
      packMember("Psalms", 23, 4, { isDue: true }),
      packMember("Psalms", 23, 2),
      packMember("Psalms", 23, 1, { isDue: true }),
    ]);

    expect(verses.map((v) => v.reference.startVerse)).toEqual([1, 4]);
    expect(verses.every((v) => v.composite === undefined)).toBe(true);
  });
});

describe("packLearningSessionVerses", () => {
  it("paces up-next verses to open learning slots and sorts in canonical Bible order", () => {
    const verses = packLearningSessionVerses(
      [
        packMember("Psalms", 23, 5, {
          status: "learning",
          learnStage: 1,
          dueAt: NOW - 1,
        }),
        packMember("Psalms", 23, 4),
        packMember("Psalms", 23, 2),
        packMember("Psalms", 23, 1),
      ],
      NOW,
    );

    // 1 active learning + 2 up-next slots filled in pack order (verses 4 and 2),
    // then sorted canonically (2, 4, 5) — verse 1 waits for a slot.
    expect(verses.map((v) => v.reference.startVerse)).toEqual([2, 4, 5]);
  });
});
