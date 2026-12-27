import { v, type Infer } from "convex/values";
import { MEMORY_STATUSES, PASSAGE_STATUSES } from "../../src/lib/memory-status";

export const pieceAttachmentValidator = v.union(
  v.literal("unreached"),
  v.literal("learning"),
  v.literal("attached"),
  v.literal("solid"),
);

/** A verse's stored status, from the list in `src/lib/memory-status.ts`. */
export const memoryStatusValidator = v.union(
  ...MEMORY_STATUSES.map((status) => v.literal(status)),
);

/** A passage's stored status, from the list in `src/lib/memory-status.ts`. */
export const passageStatusValidator = v.union(
  ...PASSAGE_STATUSES.map((status) => v.literal(status)),
);

export const qualityValidator = v.union(
  v.literal("exact"),
  v.literal("close"),
  v.literal("off"),
);

/** Where a verse try was made. */
export const verseAttemptModeValidator = v.union(
  v.literal("learn"),
  v.literal("review"),
  v.literal("deck"),
  v.literal("practice"),
);

/** The schedule returned by the pure scheduler (`MemorySchedule`). */
export const memoryScheduleValidator = v.object({
  status: memoryStatusValidator,
  learnStage: v.number(),
  stageReps: v.number(),
  ease: v.number(),
  intervalDays: v.number(),
  dueAt: v.number(),
  consecutiveCorrect: v.number(),
  lapses: v.number(),
  earlyReviewApplied: v.boolean(),
});

/** Verses in one chapter. */
export const verseSpanValidator = v.object({
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
});

/** The passages and tags a study session or scope pack covers. */
export const scopeValidator = v.object({
  books: v.array(v.string()),
  chapterRanges: v.optional(
    v.array(
      v.object({
        book: v.string(),
        startChapter: v.number(),
        endChapter: v.number(),
      }),
    ),
  ),
  tags: v.array(v.string()),
  tagMatchMode: v.union(v.literal("any"), v.literal("all")),
});

export const passageAttemptKindValidator = v.union(
  v.literal("rope"),
  v.literal("repair"),
  v.literal("review"),
  v.literal("frontier"),
);

/** `packs.passageRange`; see `PassageRange` in src/lib/passage-range.ts. */
export const passageRangeValidator = v.object({
  book: v.string(),
  startChapter: v.number(),
  startVerse: v.number(),
  endChapter: v.number(),
  endVerse: v.number(),
});

export const pieceBaseValidator = v.object({
  index: v.number(),
  ...verseSpanValidator.fields,
  sectionIndex: v.number(),
  sectionLabel: v.optional(v.string()),
});

export const passagePieceValidator = v.object({
  ...pieceBaseValidator.fields,
  attachment: pieceAttachmentValidator,
  learnStage: v.number(),
  stageReps: v.number(),
  dueAt: v.optional(v.number()),
  carriedOver: v.optional(v.boolean()),
});

/** One verse of a passage; a passage is one book. */
export const passageVerseKeyValidator = v.object({
  chapter: v.number(),
  verse: v.number(),
});

/** A verse's own score in an unhinted whole-passage try. */
export const passageVerseScoreValidator = v.object({
  chapter: v.number(),
  verse: v.number(),
  accuracy: v.number(),
});

/**
 * Stored `passageMemory` fields plus computed introduce budget, frontier, and
 * default rope-window meta. `remainingIntroduces`, `frontierIndex`,
 * `rehearsalStartIndex`, and `ropePieceIndexes` are not persisted.
 */
export const passageViewValidator = v.object({
  _id: v.id("passageMemory"),
  packId: v.id("packs"),
  status: passageStatusValidator,
  pieces: v.array(passagePieceValidator),
  addDayKey: v.optional(v.number()),
  addsOnDay: v.number(),
  ease: v.number(),
  intervalDays: v.number(),
  dueAt: v.number(),
  consecutiveCorrect: v.number(),
  lapses: v.number(),
  stageReps: v.number(),
  earlyReviewApplied: v.optional(v.boolean()),
  lastSessionAt: v.optional(v.number()),
  migratedAt: v.optional(v.number()),
  unheartedCount: v.optional(v.number()),
  keptHeartCount: v.optional(v.number()),
  migrationBannerDismissed: v.optional(v.boolean()),
  celebratedAt: v.optional(v.number()),
  needsCelebration: v.boolean(),
  startedOverAt: v.optional(v.number()),
  shakyVerses: v.optional(v.array(passageVerseKeyValidator)),
  createdAt: v.number(),
  updatedAt: v.number(),
  remainingIntroduces: v.number(),
  frontierIndex: v.number(),
  rehearsalStartIndex: v.number(),
  ropePieceIndexes: v.array(v.number()),
});

/**
 * A memorized passage as seen from one chapter's heart row (see
 * `passageHeartProgress`). Counts cover the passage; the verse range and
 * `verseStates` cover this chapter.
 */
export const passageHeartInfoValidator = v.object({
  passageMemoryId: v.id("passageMemory"),
  packId: v.id("packs"),
  title: v.string(),
  status: passageStatusValidator,
  dueAt: v.number(),
  learnedVerses: v.number(),
  totalVerses: v.number(),
  chapterCount: v.number(),
  isFirstChapter: v.boolean(),
  isLastChapter: v.boolean(),
  startVerse: v.number(),
  endVerse: v.number(),
  verseStates: v.array(
    v.object({
      verse: v.number(),
      state: v.union(
        v.literal("memorized"),
        v.literal("learning"),
        v.literal("upNext"),
      ),
    }),
  ),
});

export type PassageHeartInfoValue = Infer<typeof passageHeartInfoValidator>;
export type PassageView = Infer<typeof passageViewValidator>;

/** Passage pack card in the global Learn / Review queues. */
export const dueQueuePackItemValidator = v.object({
  kind: v.literal("pack"),
  packId: v.id("packs"),
  packName: v.string(),
  dueAt: v.number(),
  status: memoryStatusValidator,
  learnStage: v.number(),
  stageReps: v.optional(v.number()),
  ease: v.number(),
  intervalDays: v.number(),
  consecutiveCorrect: v.number(),
  lapses: v.number(),
  earlyReviewApplied: v.optional(v.boolean()),
  lastReviewedAt: v.optional(v.number()),
  members: v.array(verseSpanValidator),
  passageStatus: passageStatusValidator,
});
