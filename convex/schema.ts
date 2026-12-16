import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";
import { noteBodyValue } from "./lib/noteContent";
import {
  passagePieceValidator,
  passageRangeValidator,
  passageStatusValidator,
  passageVerseKeyValidator,
  passageVerseScoreValidator,
  qualityValidator,
} from "./lib/passageValues";

export default defineSchema({
  ...authTables,

  notes: defineTable({
    userId: v.optional(v.id("users")),
    content: v.string(),
    body: v.optional(noteBodyValue),
    tags: v.array(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
    localDate: v.optional(v.string()),
    timeZone: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .searchIndex("search_content", {
      searchField: "content",
      filterFields: ["tags", "userId"],
    }),

  /**
   * Unfinished notes. Kept off `notes` so search, tag counts, and onboarding
   * never see them. One row per `clientKey` (a new editor, or `edit/{noteId}`).
   */
  noteDrafts: defineTable({
    userId: v.id("users"),
    clientKey: v.string(),
    noteId: v.optional(v.id("notes")),
    content: v.string(),
    body: noteBodyValue,
    tags: v.array(v.string()),
    book: v.string(),
    chapter: v.number(),
    startVerse: v.number(),
    endVerse: v.number(),
    scope: v.optional(v.literal("chapter")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_clientKey", ["userId", "clientKey"])
    .index("by_userId_noteId", ["userId", "noteId"])
    .index("by_userId_book_chapter", ["userId", "book", "chapter"]),

  /**
   * A deleted draft's clientKey. In-flight upserts that land after remove
   * must not recreate the row. A later editor session with a newer
   * `clientUpdatedAt` clears the tombstone.
   */
  noteDraftDeletions: defineTable({
    userId: v.id("users"),
    clientKey: v.string(),
    deletedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_clientKey", ["userId", "clientKey"]),

  userTags: defineTable({
    userId: v.id("users"),
    tag: v.string(),
    label: v.string(),
    source: v.union(v.literal("custom"), v.literal("starter")),
    createdAt: v.number(),
    updatedAt: v.number(),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_tag", ["userId", "tag"])
    .index("by_userId_updatedAt", ["userId", "updatedAt"]),

  userSettings: defineTable({
    userId: v.id("users"),
    starterTagsSetupCompletedAt: v.optional(v.number()),
    mainOnboardingCompletedAt: v.optional(v.number()),
    advancedSearchOnboardingCompletedAt: v.optional(v.number()),
    focusModeOnboardingCompletedAt: v.optional(v.number()),
    starterTagCategoryColors: v.optional(v.record(v.string(), v.string())),
    // Legacy Mode Dock preference. No longer read; kept so existing documents
    // with "auto-hide" / "always" / "off" continue to validate.
    modeDock: v.optional(
      v.union(v.literal("auto-hide"), v.literal("always"), v.literal("off")),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_updatedAt", ["userId", "updatedAt"]),

  userFeatureHints: defineTable({
    userId: v.id("users"),
    hintId: v.string(),
    shownAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    dismissedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_hintId", ["userId", "hintId"]),

  verseRefs: defineTable({
    userId: v.optional(v.id("users")),
    book: v.string(),
    chapter: v.number(),
    startVerse: v.number(),
    endVerse: v.number(),
    /** Present when the ref targets an entire chapter (anchor verses are 1–1). */
    scope: v.optional(v.literal("chapter")),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_book_chapter", ["userId", "book", "chapter"])
    .index("by_userId_book_chapter_verses", [
      "userId",
      "book",
      "chapter",
      "startVerse",
      "endVerse",
    ])
    .index("by_userId_book_chapter_verses_scope", [
      "userId",
      "book",
      "chapter",
      "startVerse",
      "endVerse",
      "scope",
    ]),

  noteVerseLinks: defineTable({
    userId: v.optional(v.id("users")),
    noteId: v.id("notes"),
    verseRefId: v.id("verseRefs"),
  })
    .index("by_userId", ["userId"])
    .index("by_noteId", ["noteId"])
    .index("by_verseRefId", ["verseRefId"])
    .index("by_noteId_verseRefId", ["noteId", "verseRefId"])
    .index("by_userId_noteId", ["userId", "noteId"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"])
    .index("by_userId_noteId_verseRefId", ["userId", "noteId", "verseRefId"]),

  noteInlineVerseLinks: defineTable({
    userId: v.optional(v.id("users")),
    noteId: v.id("notes"),
    verseRefId: v.id("verseRefs"),
  })
    .index("by_userId", ["userId"])
    .index("by_noteId", ["noteId"])
    .index("by_verseRefId", ["verseRefId"])
    .index("by_noteId_verseRefId", ["noteId", "verseRefId"])
    .index("by_userId_noteId", ["userId", "noteId"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"])
    .index("by_userId_noteId_verseRefId", ["userId", "noteId", "verseRefId"]),

  verseLinks: defineTable({
    userId: v.optional(v.id("users")),
    verseRefId1: v.id("verseRefs"),
    verseRefId2: v.id("verseRefs"),
  })
    .index("by_userId", ["userId"])
    .index("by_verseRefId1", ["verseRefId1"])
    .index("by_verseRefId2", ["verseRefId2"])
    .index("by_userId_verseRefId1", ["userId", "verseRefId1"])
    .index("by_userId_verseRefId2", ["userId", "verseRefId2"]),

  savedVerses: defineTable({
    userId: v.id("users"),
    verseRefId: v.id("verseRefs"),
    book: v.string(),
    chapter: v.number(),
    createdAt: v.number(),
    // Set on the one heart row per chapter that represents a memorized passage.
    passageMemoryId: v.optional(v.id("passageMemory")),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"])
    .index("by_userId_book_chapter", ["userId", "book", "chapter"])
    .index("by_userId_createdAt", ["userId", "createdAt"])
    .index("by_userId_passageMemoryId", ["userId", "passageMemoryId"]),

  highlights: defineTable({
    userId: v.id("users"),
    book: v.string(),
    chapter: v.number(),
    verse: v.number(),
    startOffset: v.number(),
    endOffset: v.number(),
    color: v.string(),
    createdAt: v.number(),
    localDate: v.optional(v.string()),
    timeZone: v.optional(v.string()),
  })
    .index("by_userId_book_chapter", ["userId", "book", "chapter"])
    .index("by_userId_book_chapter_verse", [
      "userId",
      "book",
      "chapter",
      "verse",
    ]),

  gospelParallels: defineTable({
    label: v.string(),
    passages: v.array(
      v.object({
        book: v.string(),
        chapter: v.number(),
        startVerse: v.number(),
        endVerse: v.number(),
      }),
    ),
  }),

  studySessions: defineTable({
    userId: v.id("users"),
    name: v.optional(v.string()),
    scope: v.object({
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
    }),
    // The last SessionView the user had open (overview | verse-memory | teach).
    // Used to restore the view on reopen and to show a "Last: X" chip in the hub.
    lastView: v.optional(v.string()),
    createdAt: v.number(),
    lastOpenedAt: v.number(),
  }).index("by_userId_lastOpenedAt", ["userId", "lastOpenedAt"]),

  packs: defineTable({
    userId: v.id("users"),
    name: v.string(),
    kind: v.union(v.literal("scope"), v.literal("custom")),
    // Present iff kind === "scope"; identical shape to studySessions.scope.
    scope: v.optional(
      v.object({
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
      }),
    ),
    /**
     * Verse bounds of a scope pack's passage when it starts or ends
     * mid-chapter; `scope` still holds the covering chapters. Absent means
     * whole chapters.
     */
    passageRange: v.optional(passageRangeValidator),
    createdAt: v.number(),
    lastOpenedAt: v.number(),
    /**
     * Set when this pack was started from a full catalog preset (a chapter, or
     * every passage in a collection). Subset packs leave it unset.
     */
    presetId: v.optional(v.string()),
    // Absent or false → today's per-span pack Review / global due queue.
    // True → pack Review is one recitation; members are hidden from dueQueue
    // as individual cards and the pack is queued as a single item.
    unifiedReviewEnabled: v.optional(v.boolean()),
  })
    .index("by_userId_lastOpenedAt", ["userId", "lastOpenedAt"])
    .index("by_userId_presetId", ["userId", "presetId"]),

  packVerses: defineTable({
    // Custom-pack membership (ordered). Members are rows whose verse is in
    // Memory; rows survive stop and unheart so memorizing again restores them.
    userId: v.id("users"),
    packId: v.id("packs"),
    verseRefId: v.id("verseRefs"),
    order: v.number(),
    createdAt: v.number(),
  })
    .index("by_userId_packId_order", ["userId", "packId", "order"])
    .index("by_packId", ["packId"])
    .index("by_userId_packId_verseRefId", ["userId", "packId", "verseRefId"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"]),

  /**
   * Per-user note totals for tutorial milestones, so the app shell can gate
   * stages from one row instead of reading note documents. `tagCounts` holds
   * how many notes use each tag, so removing a tag can drop the distinct count.
   * A row without `builtAt` is a recount in progress: its totals cover notes
   * up to `scannedThrough` (a note `_creationTime`) and are not shown yet.
   */
  userOnboardingMilestones: defineTable({
    userId: v.id("users"),
    notesCount: v.number(),
    taggedNotesCount: v.number(),
    tagCounts: v.array(v.object({ tag: v.string(), count: v.number() })),
    updatedAt: v.number(),
    builtAt: v.optional(v.number()),
    scannedThrough: v.optional(v.number()),
  }).index("by_userId", ["userId"]),

  /**
   * Denormalized in-Memory verse status counts for O(1) memoryStats.
   * `due` is time-dependent and is still computed live from the due index.
   */
  userMemoryStats: defineTable({
    userId: v.id("users"),
    new: v.number(),
    learning: v.number(),
    reviewing: v.number(),
    mastered: v.number(),
    total: v.number(),
    updatedAt: v.number(),
    // Set once `verseMemory.inMemory` has been derived for this user.
    inMemoryBackfilledAt: v.optional(v.number()),
  }).index("by_userId", ["userId"]),

  feedbackReports: defineTable({
    userId: v.id("users"),
    kind: v.union(v.literal("bug"), v.literal("feature")),
    description: v.string(),
    createdAt: v.number(),
    path: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    logsText: v.optional(v.string()),
    screenshotId: v.optional(v.id("_storage")),
  }).index("by_userId", ["userId"]),

  verseMemory: defineTable({
    userId: v.id("users"),
    verseRefId: v.id("verseRefs"),
    status: v.union(
      v.literal("new"),
      v.literal("learning"),
      v.literal("reviewing"),
      v.literal("mastered"),
    ),
    learnStage: v.number(), // 0..3 support band index -> Read|Guided|Challenge|From Memory
    stageReps: v.optional(v.number()), // exact reps banked at the current band; a band clears only after its required reps (schema-optional for backfill, always written going forward)
    ease: v.number(), // 1.3 .. 2.8, starts 2.3
    intervalDays: v.number(),
    dueAt: v.number(), // drives review queue + dock badge (reviewing/mastered only)
    consecutiveCorrect: v.number(),
    lapses: v.number(),
    // True after one successful early (pre-due) reschedule this interval; optional for backfill
    earlyReviewApplied: v.optional(v.boolean()),
    // Optional while backfilled; true means the verse is currently in savedVerses.
    isHearted: v.optional(v.boolean()),
    // Source of truth for "the user chose to memorize this". Optional until
    // the inMemory backfill has run for the user.
    inMemory: v.optional(v.boolean()),
    lastReviewedAt: v.optional(v.number()),
    // Epoch for verse-page history after Start over. Absent until the first reset.
    startedOverAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_userId_dueAt", ["userId", "dueAt"]) // Today queue + badge
    .index("by_userId_inMemory", ["userId", "inMemory"])
    .index("by_userId_inMemory_dueAt", ["userId", "inMemory", "dueAt"])
    .index("by_userId_inMemory_status", ["userId", "inMemory", "status"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"]), // upsert on heart

  verseMemoryReviews: defineTable({
    // append-only log
    userId: v.id("users"),
    verseRefId: v.id("verseRefs"),
    verseMemoryId: v.id("verseMemory"),
    quality: v.union(v.literal("exact"), v.literal("close"), v.literal("off")), // from classifyVerseAttempt
    accuracy: v.number(), // 0..100 from verseAttemptAccuracy
    stage: v.number(), // learnStage at time of attempt
    mode: v.union(
      v.literal("learn"),
      v.literal("review"),
      v.literal("deck"),
      v.literal("practice"),
    ),
    hint: v.optional(v.literal("first-letters")),
    holdSchedule: v.optional(v.boolean()),
    refresherUsed: v.optional(v.boolean()),
    durationMs: v.optional(v.number()),
    createdAt: v.number(),
    localDate: v.optional(v.string()),
    timeZone: v.optional(v.string()),
  })
    .index("by_userId_createdAt", ["userId", "createdAt"])
    .index("by_userId_localDate", ["userId", "localDate"])
    .index("by_userId_verseRefId_createdAt", [
      "userId",
      "verseRefId",
      "createdAt",
    ])
    .index("by_verseMemoryId_createdAt", ["verseMemoryId", "createdAt"]),

  /**
   * At most one held first-try miss per verse. Nothing is counted until this
   * row is applied or replaced. `_id` is the held id.
   */
  heldVerseAttempts: defineTable({
    userId: v.id("users"),
    verseRefId: v.id("verseRefs"),
    verseMemoryId: v.id("verseMemory"),
    quality: v.union(v.literal("exact"), v.literal("close"), v.literal("off")),
    accuracy: v.number(),
    answer: v.string(),
    attemptedAt: v.number(),
    stage: v.number(),
    mode: v.union(
      v.literal("learn"),
      v.literal("review"),
      v.literal("deck"),
      v.literal("practice"),
    ),
    durationMs: v.optional(v.number()),
    wordCount: v.optional(v.number()),
    tzOffsetMinutes: v.optional(v.number()),
    timeZone: v.optional(v.string()),
    localDate: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_verseRefId", ["userId", "verseRefId"])
    .index("by_verseMemoryId", ["verseMemoryId"]),

  /**
   * A due Memorized passage's held first-try miss, like `heldVerseAttempts`.
   * At most one per passage. Nothing is counted until it is applied or
   * replaced by a finished From memory try. `_id` is the held id.
   */
  heldPassageAttempts: defineTable({
    userId: v.id("users"),
    packId: v.id("packs"),
    passageMemoryId: v.id("passageMemory"),
    quality: qualityValidator,
    accuracy: v.number(),
    /** Each verse's own score in the try. */
    verseScores: v.array(passageVerseScoreValidator),
    attemptedAt: v.number(),
    durationMs: v.optional(v.number()),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
    localDate: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_passageMemoryId", ["passageMemoryId"]),

  /**
   * 1:1 with a pack while passage mode is active. Pieces are frozen at start.
   * Per-piece `dueAt` is the learning soft-lock; row `dueAt` is maintenance
   * when status is reviewing | mastered.
   */
  passageMemory: defineTable({
    userId: v.id("users"),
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
    // Reviewing-phase exact-rep counter for scheduleNext (daily / every-other).
    stageReps: v.number(),
    earlyReviewApplied: v.optional(v.boolean()),
    lastSessionAt: v.optional(v.number()),
    migratedAt: v.optional(v.number()),
    unheartedCount: v.optional(v.number()),
    keptHeartCount: v.optional(v.number()),
    migrationBannerDismissed: v.optional(v.boolean()),
    // When the "by heart" moment was shown, so it shows once per passage.
    celebratedAt: v.optional(v.number()),
    // When the passage first left building, so the moment survives leaving
    // before it was shown. Older passages have neither and never celebrate.
    celebrationPendingAt: v.optional(v.number()),
    // Epoch for passage-page history after Start over. Absent until the first reset.
    startedOverAt: v.optional(v.number()),
    // Memorized: verses under 85% on their own in a counted try, not yet
    // recited cleanly since. The refresher hints only these.
    shakyVerses: v.optional(v.array(passageVerseKeyValidator)),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_packId", ["packId"])
    .index("by_userId", ["userId"])
    .index("by_userId_status_dueAt", ["userId", "status", "dueAt"]),

  passageReviews: defineTable({
    userId: v.id("users"),
    packId: v.id("packs"),
    passageMemoryId: v.id("passageMemory"),
    kind: v.union(
      v.literal("rope"),
      v.literal("repair"),
      v.literal("review"),
      v.literal("frontier"),
    ),
    pieceIndex: v.optional(v.number()),
    quality: qualityValidator,
    accuracy: v.number(),
    durationMs: v.optional(v.number()),
    createdAt: v.number(),
    localDate: v.optional(v.string()),
    timeZone: v.optional(v.string()),
  })
    .index("by_userId_createdAt", ["userId", "createdAt"])
    .index("by_userId_localDate", ["userId", "localDate"])
    .index("by_packId", ["packId"]),

  /**
   * 1:1 skinny cache of `passageMemory` due facts. Due/forecast/list queries
   * must not `.collect()` fat `passageMemory` rows (Convex reads `pieces`).
   */
  passageMemoryDue: defineTable({
    userId: v.id("users"),
    packId: v.id("packs"),
    passageMemoryId: v.id("passageMemory"),
    status: passageStatusValidator,
    dueAt: v.number(),
    learningDueAt: v.number(),
    addsOnDay: v.number(),
    addDayKey: v.optional(v.number()),
    hasUnreached: v.boolean(),
    hasIntroduced: v.boolean(),
    minIntroducedDueAt: v.optional(v.number()),
    solidCount: v.number(),
    attachedCount: v.number(),
    pieceCount: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_passageMemoryId", ["passageMemoryId"])
    .index("by_packId", ["packId"])
    .index("by_userId_status_dueAt", ["userId", "status", "dueAt"]),

  /** True once Memory home or the optional migration wrote every skinny row. */
  userPassageDueState: defineTable({
    userId: v.id("users"),
    backfilled: v.boolean(),
    updatedAt: v.number(),
  }).index("by_userId", ["userId"]),

  /**
   * Per-user per-local-day review aggregates for the Practice heatmap and
   * accuracy trend. `count` covers verse and passage tries; the accuracy
   * fields are verse tries only.
   */
  userMemoryReviewDays: defineTable({
    userId: v.id("users"),
    timeZone: v.string(),
    dayStart: v.number(),
    count: v.number(),
    accuracySum: v.number(),
    accuracyCount: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_timeZone_dayStart", ["userId", "timeZone", "dayStart"]),

  userMemoryReviewDayState: defineTable({
    userId: v.id("users"),
    timeZone: v.string(),
    backfilled: v.boolean(),
    // What the day totals count; an older one recounts once. Absent means 1
    // (verse tries only). See `lib/reviewActivityDays.ts`.
    version: v.optional(v.number()),
    // A recount in progress: the log table it is reading, its page cursor,
    // and the `createdAt` it has read up to.
    recount: v.optional(
      v.object({
        startedAt: v.number(),
        table: v.union(
          v.literal("verseMemoryReviews"),
          v.literal("passageReviews"),
        ),
        cursor: v.union(v.string(), v.null()),
        reached: v.optional(v.number()),
      }),
    ),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_timeZone", ["userId", "timeZone"]),

  /**
   * Per-person practice totals keyed by the stamped local date. Written
   * alongside `userMemoryReviewDays` in slice 1; reads switch in slice 2.
   */
  userPracticeDays: defineTable({
    userId: v.id("users"),
    localDate: v.string(),
    count: v.number(),
    accuracySum: v.number(),
    accuracyCount: v.number(),
  }).index("by_userId_localDate", ["userId", "localDate"]),

  /** Server time of this device's last (and previous) check-in. */
  deviceCheckIns: defineTable({
    userId: v.id("users"),
    deviceId: v.string(),
    checkedInAt: v.number(),
    previousCheckedInAt: v.optional(v.number()),
  }).index("by_userId_deviceId", ["userId", "deviceId"]),

  /** Last zone a save or check-in sent. Never dropped. */
  userTimeState: defineTable({
    userId: v.id("users"),
    lastTimeZone: v.string(),
    updatedAt: v.number(),
    /** Zone used to date unstamped history. Set once by the practice backfill. */
    legacyTimeZone: v.optional(v.string()),
    practiceBackfill: v.optional(
      v.object({
        table: v.union(
          v.literal("verseMemoryReviews"),
          v.literal("passageReviews"),
        ),
        cursor: v.union(v.string(), v.null()),
        from: v.number(),
      }),
    ),
    practiceBackfilledAt: v.optional(v.number()),
  }).index("by_userId", ["userId"]),
});
