/**
 * The statuses stored on `verseMemory` and `passageMemory` rows. The types here
 * and the validators in `convex/lib/passageValues.ts` come from these lists, so
 * add a status here and nowhere else. The stored strings are in the database:
 * renaming one needs a migration.
 */

/** Verse lifecycle, in order toward mastery. */
export const MEMORY_STATUSES = [
  "new",
  "learning",
  "reviewing",
  "mastered",
] as const;

/** Verse-memory lifecycle status. */
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

/** Passage lifecycle, in order toward mastery. */
export const PASSAGE_STATUSES = ["building", "reviewing", "mastered"] as const;

/** Passage-memory lifecycle status. */
export type PassageStatus = (typeof PASSAGE_STATUSES)[number];
