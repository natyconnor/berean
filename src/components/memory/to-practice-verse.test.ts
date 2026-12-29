import { describe, expect, it } from "vitest";

import type { Id } from "../../../convex/_generated/dataModel";

import {
  dueQueueEntryToPracticeVerse,
  type DueQueuePackEntry,
} from "./to-practice-verse";

const PACK_ID = "pack_1" as Id<"packs">;

const PSALM_23_PIECES = [
  { book: "Psalms", chapter: 23, startVerse: 1, endVerse: 3 },
  { book: "Psalms", chapter: 23, startVerse: 4, endVerse: 6 },
];

function packEntry(
  overrides: Partial<DueQueuePackEntry> = {},
): DueQueuePackEntry {
  return {
    kind: "pack",
    packId: PACK_ID,
    packName: "Psalm 23",
    dueAt: 50,
    status: "reviewing",
    learnStage: 3,
    members: PSALM_23_PIECES,
    passageStatus: "reviewing",
    ...overrides,
  };
}

describe("dueQueueEntryToPracticeVerse", () => {
  it("keeps a verse row (with or without kind) as a plain card", () => {
    const verse = dueQueueEntryToPracticeVerse({
      verseRefId: "vr_1" as Id<"verseRefs">,
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
      learnStage: 3,
      status: "reviewing",
      dueAt: 100,
    });
    expect(verse.reference).toEqual({
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
    expect(verse.composite).toBeUndefined();
  });

  it("turns a passage into one composite card led by its first piece", () => {
    const verse = dueQueueEntryToPracticeVerse(packEntry());
    expect(verse.reference).toEqual(PSALM_23_PIECES[0]);
    expect(verse.dueAt).toBe(50);
    expect(verse.composite).toEqual({
      packId: PACK_ID,
      packName: "Psalm 23",
      members: PSALM_23_PIECES,
      passageStatus: "reviewing",
    });
  });

  it("refuses a pack entry with no members rather than inventing a reference", () => {
    expect(() =>
      dueQueueEntryToPracticeVerse(packEntry({ members: [] })),
    ).toThrow(/missing members/);
  });
});
