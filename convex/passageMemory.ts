import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { acceptedStampFor, stampArgValidators } from "./lib/dayStamp";
import {
  deletePassageAndReviews,
  findPassageByPackId,
  insertPassageMemory,
  insertPassageReview,
  loadPassageForPack,
  markPassageCelebrated,
  memberToHeart,
  memberToSchedule,
  passageReviewTries,
  patchPassageMemory,
  requireOwnedPack,
  requirePassageForPack,
  toBuildingPassagePackItem,
  toPassageView,
  withNormalizedPieces,
} from "./lib/passageMemory";
import { celebrationPendingPatch } from "./lib/passageCelebration";
import {
  dueQueuePackItemValidator,
  passageAttemptKindValidator,
  passageVerseScoreValidator,
  passageViewValidator,
  pieceBaseValidator,
  qualityValidator,
} from "./lib/passageValues";
import {
  filterScopeMembers,
  loadCustomPackVerseRefIds,
  loadInMemoryMembers,
  loadPassageMemoryByUser,
} from "./lib/packs";
import {
  ensurePassageDueBackfill,
  loadPassageDueRecords,
} from "./lib/passageDue";
import { ensurePassageHearts, stopMemorizingVerse } from "./lib/memorize";
import {
  applyHeldPassageById,
  commitPassageReview,
  deleteHeldForPassage,
  deleteHeldPassageIfOwned,
  holdPassageMiss,
} from "./lib/heldPassageAttempts";
import { SHORT_VERSE_WORDS } from "../src/lib/memory-scheduler";
import { shakyAfterUnhintedTry } from "../src/lib/passage-shaky";
import {
  packAllowsPassageMode,
  rangeAllowsPassageMode,
} from "../src/lib/passage-eligibility";
import {
  isPassageDueForLearning,
  isProjectedPassageDueForLearning,
} from "../src/lib/passage-due";
import {
  isPassagePieceLocked,
  passageTodayKey,
  progressPassagePiece,
  remainingIntroduces,
} from "../src/lib/passage-frontier";
import {
  absorbedVerseItems,
  assertPiecesMatchScope,
  findOverlappingPassage,
  freshReviewingSchedule,
  planStart,
} from "../src/lib/passage-start";
import { startOverPassagePatch } from "../src/lib/memory-start-over";

/**
 * Passage-mode overlay on a pack. Returns `null` when the caller is
 * unauthenticated, the pack is missing or unowned, or no passage row exists.
 */
export const getForPack = query({
  args: {
    packId: v.string(),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: v.union(passageViewValidator, v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;

    const packId = ctx.db.normalizeId("packs", args.packId);
    if (!packId) return null;

    const row = await loadPassageForPack(ctx, packId, userId);
    if (!row) return null;

    return toPassageView(row, args.now, args.tzOffsetMinutes, args.timeZone);
  },
});

/** How many recent passage logs the stale check scans. */
const RECENT_REVIEW_SCAN = 20;

/** The passage's recent review tries, newest first, for the stale check. */
export const recentReviews = query({
  args: { packId: v.id("packs") },
  returns: v.array(v.object({ accuracy: v.number(), createdAt: v.number() })),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const row = await loadPassageForPack(ctx, args.packId, userId);
    if (!row) return [];
    const logs = await ctx.db
      .query("passageReviews")
      .withIndex("by_packId", (q) => q.eq("packId", args.packId))
      .order("desc")
      .take(RECENT_REVIEW_SCAN);
    return passageReviewTries(logs, row._id);
  },
});

/**
 * Explicit opt-in. Idempotent if a passage row already exists. Otherwise
 * freezes client-supplied pieces (seeded from the in-Memory members' progress;
 * a pack with `passageRange` has only members inside it, and its pieces must
 * cover it exactly), writes one passage heart per chapter over the pieces'
 * verses, absorbs standalone verse items inside the passage, and clears
 * unified recitation. Never unhearts anything. Does not run on pack open
 * alone.
 */
export const start = mutation({
  args: {
    packId: v.id("packs"),
    pieces: v.array(pieceBaseValidator),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: passageViewValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const pack = await requireOwnedPack(ctx, args.packId, userId);

    const existing = await findPassageByPackId(ctx, pack._id);
    if (existing) {
      if (existing.userId !== userId) {
        throw new Error("Passage mode is not available for this pack");
      }
      return toPassageView(
        existing,
        args.now,
        args.tzOffsetMinutes,
        args.timeZone,
      );
    }

    const range = pack.passageRange ?? null;
    if (
      pack.kind !== "scope" ||
      !pack.scope ||
      !packAllowsPassageMode(pack.scope) ||
      (range !== null && !rangeAllowsPassageMode(range))
    ) {
      throw new ConvexError("This pack can't be learned as a passage");
    }

    assertPiecesMatchScope(args.pieces, pack.scope, range);

    const overlapping = findOverlappingPassage(
      args.pieces,
      (await loadPassageMemoryByUser(ctx, userId)).filter(
        (passage) => passage.packId !== pack._id,
      ),
    );
    if (overlapping) {
      const other = await ctx.db.get(overlapping.packId);
      throw new ConvexError(
        other
          ? `This overlaps ${other.name}, which you're memorizing. Stop it first.`
          : "This overlaps a passage you're memorizing. Stop it first.",
      );
    }

    // In-Memory verses already inside the range carry their progress over.
    const members = filterScopeMembers(
      await loadInMemoryMembers(ctx, userId),
      pack.scope,
      pack.passageRange,
    );
    const now = Date.now();
    const plan = planStart({
      pieces: args.pieces,
      hearts: members.map(memberToHeart),
      scope: pack.scope,
      unifiedEnabled: pack.unifiedReviewEnabled === true,
      memberSchedules: members.map(memberToSchedule),
      now,
      tzOffsetMinutes: args.tzOffsetMinutes,
      timeZone: args.timeZone,
    });

    // Re-check before side effects / insert to collapse concurrent starts.
    const raced = await findPassageByPackId(ctx, pack._id);
    if (raced) {
      if (raced.userId !== userId) {
        throw new Error("Passage mode is not available for this pack");
      }
      return toPassageView(
        raced,
        args.now,
        args.tzOffsetMinutes,
        args.timeZone,
      );
    }

    await ctx.db.patch(pack._id, { unifiedReviewEnabled: false });

    const row = await insertPassageMemory(ctx, {
      userId,
      packId: pack._id,
      plan,
      now,
    });
    await ensurePassageHearts(ctx, userId, row, now);

    const customPackVerseRefIds = await loadCustomPackVerseRefIds(ctx, userId);
    const absorbed = absorbedVerseItems(
      members.map((member) => ({
        ...member,
        inCustomPack: customPackVerseRefIds.has(member.verseRefId),
      })),
      row.pieces,
    );
    for (const member of absorbed) {
      await stopMemorizingVerse(ctx, userId, member.verseRefId, now);
    }

    return toPassageView(row, args.now, args.tzOffsetMinutes, args.timeZone);
  },
});

/**
 * Removes the passage overlay and its progress. Its passage hearts stay as
 * plain range hearts. Pack UX reverts to a verse collection.
 */
export const stop = mutation({
  args: { packId: v.id("packs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = await requirePassageForPack(ctx, args.packId, userId);
    await deletePassageAndReviews(ctx, row);
    return null;
  },
});

/**
 * Next unreached piece → learning Read. Throws if the daily introduce budget
 * is exhausted or no unreached piece remains.
 */
export const introduceNext = mutation({
  args: {
    packId: v.id("packs"),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: passageViewValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = await requirePassageForPack(ctx, args.packId, userId);
    if (row.status !== "building") {
      throw new Error("No unreached pieces left");
    }

    const now = Date.now();
    const todayKey = passageTodayKey(now, args.tzOffsetMinutes, args.timeZone);
    const remaining = remainingIntroduces({
      addsOnDay: row.addsOnDay,
      addDayKey: row.addDayKey,
      todayKey,
    });
    if (remaining <= 0) {
      throw new Error("Daily introduce budget is exhausted");
    }

    const currentPieces = withNormalizedPieces(row).pieces;
    const nextIndex = currentPieces.findIndex(
      (piece) => piece.attachment === "unreached",
    );
    const target = currentPieces[nextIndex];
    if (nextIndex < 0 || !target) {
      throw new Error("No unreached pieces left");
    }

    const pieces = currentPieces.map((piece, index) =>
      index === nextIndex
        ? {
            ...piece,
            attachment: "learning" as const,
            learnStage: 0,
            stageReps: 0,
            dueAt: now,
          }
        : piece,
    );

    const usedToday = row.addDayKey === todayKey ? row.addsOnDay : 0;
    const patched = await patchPassageMemory(ctx, row._id, {
      pieces,
      addDayKey: todayKey,
      addsOnDay: usedToday + 1,
      lastSessionAt: now,
      updatedAt: now,
    });
    return toPassageView(patched, now, args.tzOffsetMinutes, args.timeZone);
  },
});

/** Each verse's own score in an unhinted whole-passage try. */
const verseScoresValidator = v.array(passageVerseScoreValidator);

/**
 * Log a graded attempt. Frontier applies per-piece learning rules; rope/repair
 * log only. A review goes through `commitPassageReview`. `refresherUsed`
 * marks a refresher's From memory try; `replaceHeldId` is the held first try
 * it replaces, which then no longer counts.
 */
export const recordAttempt = mutation({
  args: {
    packId: v.id("packs"),
    kind: passageAttemptKindValidator,
    quality: qualityValidator,
    accuracy: v.number(),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
    ...stampArgValidators,
    durationMs: v.optional(v.number()),
    pieceIndex: v.optional(v.number()),
    wordCount: v.optional(v.number()),
    verseScores: v.optional(verseScoresValidator),
    refresherUsed: v.optional(v.boolean()),
    replaceHeldId: v.optional(v.id("heldPassageAttempts")),
  },
  returns: passageViewValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = withNormalizedPieces(
      await requirePassageForPack(ctx, args.packId, userId),
    );
    const stamp = await acceptedStampFor(ctx, userId, args);
    const at = stamp.at;

    if (args.kind === "review") {
      const held = args.replaceHeldId
        ? await deleteHeldPassageIfOwned(ctx, userId, args.replaceHeldId)
        : null;
      const next = await commitPassageReview(ctx, row, {
        quality: args.quality,
        accuracy: args.accuracy,
        now: at,
        tzOffsetMinutes: args.tzOffsetMinutes,
        timeZone: args.timeZone,
        durationMs: args.durationMs,
        verseScores: args.verseScores,
        refresherUsed: args.refresherUsed,
        heldMissAccuracy: held?.accuracy,
        doneAt: args.doneAt,
        deviceId: args.deviceId,
        stamp,
        clientNow: args.now,
      });
      return toPassageView(next, args.now, args.tzOffsetMinutes, args.timeZone);
    }

    await insertPassageReview(ctx, {
      userId,
      packId: row.packId,
      passageMemoryId: row._id,
      kind: args.kind,
      quality: args.quality,
      accuracy: args.accuracy,
      now: at,
      timeZone: args.timeZone,
      durationMs: args.durationMs,
      pieceIndex: args.pieceIndex,
      doneAt: args.doneAt,
      deviceId: args.deviceId,
      stamp,
      clientNow: args.now,
    });

    let next;

    if (args.kind === "frontier") {
      if (args.pieceIndex === undefined) {
        throw new Error("pieceIndex is required for a frontier attempt");
      }
      const piece = row.pieces[args.pieceIndex];
      if (!piece) {
        throw new Error("Invalid pieceIndex");
      }
      if (piece.attachment === "unreached") {
        throw new Error(
          "Cannot record a frontier attempt on an unreached piece",
        );
      }

      let pieces = row.pieces;
      if (!isPassagePieceLocked(piece, at)) {
        const progressed = progressPassagePiece(piece, {
          accuracy: args.accuracy,
          now: at,
          tzOffsetMinutes: args.tzOffsetMinutes,
          timeZone: args.timeZone,
          wordCount: resolvedPassageWordCount(args.wordCount),
        });
        pieces = row.pieces.map((current, index) =>
          index === args.pieceIndex ? progressed : current,
        );
      }

      const allSolid =
        pieces.length > 0 &&
        pieces.every((current) => current.attachment === "solid");
      const graduating = allSolid && row.status === "building";
      const schedule = graduating
        ? freshReviewingSchedule(at, args.tzOffsetMinutes, args.timeZone)
        : null;

      next = await patchPassageMemory(ctx, row._id, {
        pieces,
        lastSessionAt: at,
        updatedAt: at,
        ...(schedule
          ? {
              status: "reviewing" as const,
              ...celebrationPendingPatch(row, "reviewing", at),
              ease: schedule.ease,
              intervalDays: schedule.intervalDays,
              dueAt: schedule.dueAt,
              consecutiveCorrect: schedule.consecutiveCorrect,
              lapses: schedule.lapses,
              stageReps: schedule.stageReps,
              earlyReviewApplied: schedule.earlyReviewApplied,
            }
          : {}),
      });
    } else {
      next = await patchPassageMemory(ctx, row._id, {
        pieces: row.pieces,
        lastSessionAt: at,
        updatedAt: at,
      });
    }

    return toPassageView(next, args.now, args.tzOffsetMinutes, args.timeZone);
  },
});

/**
 * Store a due Memorized passage's first unhinted miss without counting it.
 * At most one per passage. Schedules a one-shot backstop that no-ops if the
 * held try is already gone.
 */
export const holdAttempt = mutation({
  args: {
    packId: v.id("packs"),
    quality: qualityValidator,
    accuracy: v.number(),
    verseScores: verseScoresValidator,
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
    ...stampArgValidators,
    durationMs: v.optional(v.number()),
  },
  returns: v.object({ heldId: v.id("heldPassageAttempts") }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = await requirePassageForPack(ctx, args.packId, userId);
    const stamp = await acceptedStampFor(ctx, userId, args);
    const heldId = await holdPassageMiss(
      ctx,
      row,
      {
        quality: args.quality,
        accuracy: args.accuracy,
        verseScores: args.verseScores,
        attemptedAt: stamp.at,
        tzOffsetMinutes: args.tzOffsetMinutes,
        stamp,
        ...(args.timeZone !== undefined ? { timeZone: args.timeZone } : {}),
        ...(args.doneAt !== undefined ? { doneAt: args.doneAt } : {}),
        ...(args.deviceId !== undefined ? { deviceId: args.deviceId } : {}),
        ...(args.durationMs !== undefined
          ? { durationMs: args.durationMs }
          : {}),
      },
      internal.passageMemory.applyHeldAttemptBackstop,
    );
    return { heldId };
  },
});

/**
 * Apply a held miss as today's counted review. A missing id is a no-op;
 * either way the passage's current view comes back (null when it is gone).
 */
export const applyHeldAttempt = mutation({
  args: {
    heldId: v.id("heldPassageAttempts"),
    packId: v.id("packs"),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: v.union(passageViewValidator, v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await applyHeldPassageById(ctx, args.heldId, userId);
    const row = await loadPassageForPack(ctx, args.packId, userId);
    return row
      ? toPassageView(row, Date.now(), args.tzOffsetMinutes, args.timeZone)
      : null;
  },
});

/** Closed-tab backstop. Does nothing when the held try is already gone. */
export const applyHeldAttemptBackstop = internalMutation({
  args: { heldId: v.id("heldPassageAttempts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await applyHeldPassageById(ctx, args.heldId);
    return null;
  },
});

/**
 * An unhinted practice-only recital of a Memorized passage (Try another
 * refresher). Verses at 85%+ stop being shaky; nothing else changes and no
 * attempt is logged.
 */
export const notePracticeRecital = mutation({
  args: {
    packId: v.id("packs"),
    verseScores: verseScoresValidator,
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: passageViewValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = withNormalizedPieces(
      await requirePassageForPack(ctx, args.packId, userId),
    );
    const now = Date.now();
    if (row.status !== "reviewing" && row.status !== "mastered") {
      return toPassageView(row, now, args.tzOffsetMinutes, args.timeZone);
    }
    await ctx.db.patch(row._id, {
      shakyVerses: shakyAfterUnhintedTry(
        row.shakyVerses ?? [],
        args.verseScores,
        false,
      ),
    });
    const next = await ctx.db.get(row._id);
    if (!next) throw new Error("Failed to update passage memory");
    return toPassageView(next, now, args.tzOffsetMinutes, args.timeZone);
  },
});

/**
 * The "by heart" moment was shown for this passage. It is owed from the first
 * move out of building until this runs, even across sessions.
 */
export const markCelebrated = mutation({
  args: { packId: v.id("packs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = await requirePassageForPack(ctx, args.packId, userId);
    await markPassageCelebrated(ctx, row, Date.now());
    return null;
  },
});

export const dismissMigrationBanner = mutation({
  args: { packId: v.id("packs") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = await requirePassageForPack(ctx, args.packId, userId);
    await patchPassageMemory(ctx, row._id, {
      migrationBannerDismissed: true,
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Building passage packs with a learning session available today. Only packs
 * that already have a `passageMemory` row appear — an eligible collection
 * without opt-in is not a Learn card. Reviewing/mastered rows belong in
 * `verseMemory.dueQueue`, not here.
 */
export const dueForLearning = query({
  args: {
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: v.array(dueQueuePackItemValidator),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];

    const projected = await loadPassageDueRecords(ctx, userId, args.now);
    const items: Array<
      NonNullable<ReturnType<typeof toBuildingPassagePackItem>>
    > = [];
    for (const due of projected) {
      if (
        !isProjectedPassageDueForLearning(
          due,
          args.now,
          args.tzOffsetMinutes,
          args.timeZone,
        )
      ) {
        continue;
      }
      const raw = await ctx.db.get(due.passageMemoryId);
      if (!raw || raw.userId !== userId) continue;
      const row = withNormalizedPieces(raw);
      if (
        !isPassageDueForLearning(
          row,
          args.now,
          args.tzOffsetMinutes,
          args.timeZone,
        )
      ) {
        continue;
      }
      const pack = await ctx.db.get(row.packId);
      if (!pack || pack.userId !== userId) continue;
      const item = toBuildingPassagePackItem(pack, row, args.now);
      if (item) items.push(item);
    }
    return items.sort((a, b) => a.dueAt - b.dueAt);
  },
});

/**
 * Write skinny `passageMemoryDue` rows for this user so dashboard due queries
 * stop collecting fat `pieces` arrays. Idempotent. Memory home calls this
 * instead of doing the work inside Saving / a passage grade.
 */
export const ensureDueBackfill = mutation({
  args: { now: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    void args.now;
    await ensurePassageDueBackfill(ctx, userId, Date.now());
    return null;
  },
});

/**
 * Reset every piece to unreached and the passage to learning, due now.
 * Attempt rows stay. Review-day totals are not touched.
 */
export const startOver = mutation({
  args: {
    packId: v.id("packs"),
    now: v.number(),
    tzOffsetMinutes: v.number(),
    timeZone: v.optional(v.string()),
  },
  returns: passageViewValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const row = withNormalizedPieces(
      await requirePassageForPack(ctx, args.packId, userId),
    );
    await deleteHeldForPassage(ctx, row._id);
    const now = Date.now();
    const next = await patchPassageMemory(ctx, row._id, {
      ...startOverPassagePatch(row.pieces, now),
      updatedAt: now,
    });
    return toPassageView(next, now, args.tzOffsetMinutes, args.timeZone);
  },
});

function resolvedPassageWordCount(wordCount: number | undefined): number {
  if (
    wordCount === undefined ||
    !Number.isFinite(wordCount) ||
    wordCount <= 0
  ) {
    return SHORT_VERSE_WORDS;
  }
  return Math.min(500, Math.round(wordCount));
}
