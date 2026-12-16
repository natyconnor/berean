import { mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { getCurrentUserId } from "./lib/auth";
import {
  clearPracticeBackfillState,
  startPracticeBackfill,
} from "./lib/practiceBackfill";
import { readUserTimeState } from "./lib/dayStamp";
import { findOrCreateVerseRefId } from "./lib/verseRefs";
import { adjustUserMemoryStats } from "./lib/verseMemory";
import { ensurePassageHearts } from "./lib/memorize";
import {
  ensurePassageDueBackfill,
  upsertPassageMemoryDue,
} from "./lib/passageDue";
import { isDueForLearning, isDueForReview } from "../src/lib/memory-scheduler";
import { buildPreviewMemorySeed } from "../src/lib/preview-memory-seed";
import {
  buildPreviewPassagePacks,
  previewPassageMemoryFields,
} from "../src/lib/preview-passage-seed";
import {
  PREVIEW_SEED_FLAG,
  assertPreviewSeedSetAllowed,
  resolvePreviewSeedSet,
} from "../src/lib/preview-seed-set";

async function isAnonymousUser(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<boolean> {
  const account = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) =>
      q.eq("userId", userId).eq("provider", "anonymous"),
    )
    .unique();
  return account !== null;
}

function isProdDeployment(): boolean {
  return process.env.CONVEX_DEPLOYMENT?.startsWith("prod:") === true;
}

/**
 * Preview/dev sample data is meant for throwaway accounts. On a production
 * Convex deployment we only allow anonymous users (Vercel preview auto-sign-in)
 * so a Google session that happens to open a preview URL cannot wipe real
 * hearted verses.
 */
async function assertPreviewMemorySeedAllowed(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  if (!isProdDeployment()) return;
  if (await isAnonymousUser(ctx, userId)) return;
  throw new ConvexError(
    "Sample memory data on production is limited to anonymous preview users.",
  );
}

async function clearUserMemory(ctx: MutationCtx, userId: Id<"users">) {
  const passageReviews = await ctx.db
    .query("passageReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect();
  for (const review of passageReviews) {
    await ctx.db.delete(review._id);
  }

  const passages = await ctx.db
    .query("passageMemory")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const passage of passages) {
    await ctx.db.delete(passage._id);
  }

  const passageDue = await ctx.db
    .query("passageMemoryDue")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const row of passageDue) {
    await ctx.db.delete(row._id);
  }

  const passageDueState = await ctx.db
    .query("userPassageDueState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  if (passageDueState) await ctx.db.delete(passageDueState._id);

  const reviewDays = await ctx.db
    .query("userMemoryReviewDays")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const row of reviewDays) {
    await ctx.db.delete(row._id);
  }

  const reviewDayState = await ctx.db
    .query("userMemoryReviewDayState")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const row of reviewDayState) {
    await ctx.db.delete(row._id);
  }

  await clearPracticeBackfillState(ctx, userId);

  const packs = await ctx.db
    .query("packs")
    .withIndex("by_userId_lastOpenedAt", (q) => q.eq("userId", userId))
    .collect();
  for (const pack of packs) {
    const members = await ctx.db
      .query("packVerses")
      .withIndex("by_packId", (q) => q.eq("packId", pack._id))
      .collect();
    for (const member of members) {
      await ctx.db.delete(member._id);
    }
    await ctx.db.delete(pack._id);
  }

  const reviews = await ctx.db
    .query("verseMemoryReviews")
    .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
    .collect();
  for (const review of reviews) {
    await ctx.db.delete(review._id);
  }

  const memories = await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_dueAt", (q) => q.eq("userId", userId))
    .collect();
  for (const memory of memories) {
    await ctx.db.delete(memory._id);
  }

  const saved = await ctx.db
    .query("savedVerses")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  for (const row of saved) {
    await ctx.db.delete(row._id);
  }

  const stats = await ctx.db
    .query("userMemoryStats")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  if (stats) await ctx.db.delete(stats._id);
}

/** Seeded rows already set `inMemory`; mark the lazy backfill as done. */
async function stampInMemoryBackfill(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
) {
  const stats = await ctx.db
    .query("userMemoryStats")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .unique();
  if (stats) {
    await ctx.db.patch(stats._id, { inMemoryBackfilledAt: now });
  } else {
    await ctx.db.insert("userMemoryStats", {
      userId,
      new: 0,
      learning: 0,
      reviewing: 0,
      mastered: 0,
      total: 0,
      updatedAt: now,
      inMemoryBackfilledAt: now,
    });
  }
}

const seedSummaryValidator = v.object({
  verseCount: v.number(),
  packCount: v.number(),
  reviewLogCount: v.number(),
  dueReviewCount: v.number(),
  learningDueCount: v.number(),
  verses: v.array(
    v.object({
      id: v.string(),
      label: v.string(),
      howToTry: v.string(),
      book: v.string(),
      chapter: v.number(),
      startVerse: v.number(),
      endVerse: v.number(),
    }),
  ),
  packs: v.array(
    v.object({
      name: v.string(),
      description: v.string(),
      verseCount: v.number(),
    }),
  ),
  passagePacks: v.array(
    v.object({
      name: v.string(),
      description: v.string(),
      howToTry: v.string(),
      role: v.string(),
    }),
  ),
});

export const seedPreviewMemory = mutation({
  args: {
    now: v.number(),
    tzOffsetMinutes: v.optional(v.number()),
    /** Preview small set (`previewSeed` tokens). Omitted: the full sample. */
    tokens: v.optional(v.array(v.string())),
  },
  returns: seedSummaryValidator,
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    await assertPreviewMemorySeedAllowed(ctx, userId);
    let only;
    if (args.tokens !== undefined) {
      assertPreviewSeedSetAllowed(process.env[PREVIEW_SEED_FLAG]);
      only = resolvePreviewSeedSet(args.tokens);
    }

    const tzOffsetMinutes =
      args.tzOffsetMinutes ?? new Date(args.now).getTimezoneOffset();
    // The stale test fixture never reaches a production deployment.
    const plan = buildPreviewMemorySeed(args.now, {
      staleFixture: !isProdDeployment(),
      only,
    });
    const passagePacks = buildPreviewPassagePacks(
      args.now,
      tzOffsetMinutes,
      process.env.CONVEX_DEPLOYMENT,
      only?.passagePackIds,
    );
    await clearUserMemory(ctx, userId);

    const memoryIdByVerseId = new Map<string, Id<"verseMemory">>();
    const verseRefIdByVerseId = new Map<string, Id<"verseRefs">>();

    for (const verse of plan.verses) {
      const verseRefId = await findOrCreateVerseRefId(
        ctx,
        userId,
        verse.reference,
      );
      await ctx.db.insert("savedVerses", {
        userId,
        verseRefId,
        book: verse.reference.book,
        chapter: verse.reference.chapter,
        createdAt: args.now,
      });

      const memoryId = await ctx.db.insert("verseMemory", {
        userId,
        verseRefId,
        status: verse.schedule.status,
        learnStage: verse.schedule.learnStage,
        stageReps: verse.schedule.stageReps,
        ease: verse.schedule.ease,
        intervalDays: verse.schedule.intervalDays,
        dueAt: verse.schedule.dueAt,
        consecutiveCorrect: verse.schedule.consecutiveCorrect,
        lapses: verse.schedule.lapses,
        earlyReviewApplied: verse.schedule.earlyReviewApplied,
        lastReviewedAt: verse.lastReviewedAt,
        isHearted: true,
        inMemory: verse.inMemory,
        createdAt: args.now,
      });
      if (verse.inMemory) {
        await adjustUserMemoryStats(
          ctx,
          userId,
          args.now,
          null,
          verse.schedule.status,
        );
      }

      memoryIdByVerseId.set(verse.id, memoryId);
      verseRefIdByVerseId.set(verse.id, verseRefId);
    }

    for (const review of plan.reviews) {
      const verseRefId = verseRefIdByVerseId.get(review.verseId);
      const verseMemoryId = memoryIdByVerseId.get(review.verseId);
      if (!verseRefId || !verseMemoryId) continue;
      await ctx.db.insert("verseMemoryReviews", {
        userId,
        verseRefId,
        verseMemoryId,
        quality: review.quality,
        accuracy: review.accuracy,
        stage: review.stage,
        mode: review.mode,
        createdAt: review.createdAt,
      });
    }

    for (const pack of plan.packs) {
      const packId = await ctx.db.insert("packs", {
        userId,
        name: pack.name,
        kind: "custom",
        createdAt: args.now,
        lastOpenedAt: args.now,
      });
      let order = 0;
      for (const verseId of pack.verseIds) {
        const verseRefId = verseRefIdByVerseId.get(verseId);
        if (!verseRefId) continue;
        await ctx.db.insert("packVerses", {
          userId,
          packId,
          verseRefId,
          order,
          createdAt: args.now,
        });
        order += 1;
      }
    }

    for (const pack of passagePacks) {
      const packId = await ctx.db.insert("packs", {
        userId,
        name: pack.name,
        kind: "scope",
        scope: pack.scope,
        createdAt: args.now,
        lastOpenedAt: args.now,
      });
      if (!pack.passage) continue;
      const passageId = await ctx.db.insert("passageMemory", {
        userId,
        packId,
        ...previewPassageMemoryFields(pack.passage, args.now),
      });
      for (const review of pack.passage.reviews ?? []) {
        await ctx.db.insert("passageReviews", {
          userId,
          packId,
          passageMemoryId: passageId,
          kind: "review",
          quality: review.quality,
          accuracy: review.accuracy,
          createdAt: review.createdAt,
        });
      }
      const passageRow = await ctx.db.get(passageId);
      if (passageRow) {
        await upsertPassageMemoryDue(ctx, passageRow, args.now);
        await ensurePassageHearts(ctx, userId, passageRow, args.now);
      }
    }

    await ensurePassageDueBackfill(ctx, userId, args.now);
    await stampInMemoryBackfill(ctx, userId, args.now);
    const timeState = await readUserTimeState(ctx, userId);
    await startPracticeBackfill(
      ctx,
      userId,
      timeState?.lastTimeZone ?? "UTC",
      internal.serverClock.continuePracticeBackfill,
    );

    const dueReviewCount = plan.verses.filter((verse) =>
      isDueForReview(verse.schedule, args.now),
    ).length;
    const learningDueCount = plan.verses.filter((verse) =>
      isDueForLearning(
        { ...verse.schedule, lastReviewedAt: verse.lastReviewedAt },
        args.now,
      ),
    ).length;

    return {
      verseCount: plan.verses.length,
      packCount: plan.packs.length + passagePacks.length,
      reviewLogCount: plan.reviews.length,
      dueReviewCount,
      learningDueCount,
      verses: plan.verses.map((verse) => ({
        id: verse.id,
        label: verse.label,
        howToTry: verse.howToTry,
        book: verse.reference.book,
        chapter: verse.reference.chapter,
        startVerse: verse.reference.startVerse,
        endVerse: verse.reference.endVerse,
      })),
      packs: plan.packs.map((pack) => ({
        name: pack.name,
        description: pack.description,
        verseCount: pack.verseIds.length,
      })),
      passagePacks: passagePacks.map((pack) => ({
        name: pack.name,
        description: pack.description,
        howToTry: pack.howToTry,
        role: pack.role,
      })),
    };
  },
});
