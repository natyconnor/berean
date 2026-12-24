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
import { rebuildYearStats } from "./lib/yearStats";
import {
  ensurePassageDueBackfill,
  upsertPassageMemoryDue,
} from "./lib/passageDue";
import { createPlainTextNoteBody } from "./lib/noteContent";
import {
  DAY_MS,
  isDueForLearning,
  isDueForReview,
} from "../src/lib/memory-scheduler";
import { buildPreviewMemorySeed } from "../src/lib/preview-memory-seed";
import {
  buildPreviewPassagePacks,
  previewPassageMemoryFields,
} from "../src/lib/preview-passage-seed";
import {
  DORMANT_SLICE_1_SEED_TOKEN,
  NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
  PREVIEW_SEED_FLAG,
  assertPreviewSeedSetAllowed,
  peelPreviewOnlySeedTokens,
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

function assertPreviewOnlyTokenAllowed(token: string): void {
  assertPreviewSeedSetAllowed(process.env[PREVIEW_SEED_FLAG]);
  if (isProdDeployment()) {
    throw new Error(`${token} loads only on preview deployments.`);
  }
}

async function dropUserTimeState(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<void> {
  const timeState = await readUserTimeState(ctx, userId);
  if (timeState) await ctx.db.delete(timeState._id);
}

/**
 * After the normal seed: unstamped verse and passage tries, no
 * `userPracticeDays`, no `userTimeState`, no backfill.
 */
async function leaveDormantUnbackfilled(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
): Promise<void> {
  const packId = await ctx.db.insert("packs", {
    userId,
    name: "Dormant unstamped passage",
    kind: "custom",
    createdAt: now,
    lastOpenedAt: now,
  });
  const passageId = await ctx.db.insert("passageMemory", {
    userId,
    packId,
    status: "reviewing",
    pieces: [],
    addsOnDay: 0,
    ease: 1.8,
    intervalDays: 2,
    dueAt: now,
    consecutiveCorrect: 4,
    lapses: 0,
    stageReps: 0,
    createdAt: now - 10 * DAY_MS,
    updatedAt: now - 2 * DAY_MS,
  });
  for (const daysAgo of [3, 2]) {
    await ctx.db.insert("passageReviews", {
      userId,
      packId,
      passageMemoryId: passageId,
      kind: "review",
      quality: "exact",
      accuracy: 100,
      createdAt: now - daysAgo * DAY_MS,
    });
  }
  await dropUserTimeState(ctx, userId);
}

/**
 * Unstamped notes and highlights, no practice logs, no `userTimeState`.
 */
async function leaveNotesHighlightsOnly(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
): Promise<void> {
  for (const row of await ctx.db
    .query("notes")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }
  for (const row of await ctx.db
    .query("highlights")
    .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }
  const createdAt = now - DAY_MS;
  await ctx.db.insert("notes", {
    userId,
    content: "Preview unstamped note",
    body: createPlainTextNoteBody("Preview unstamped note"),
    tags: [],
    createdAt,
    updatedAt: createdAt,
  });
  await ctx.db.insert("highlights", {
    userId,
    book: "John",
    chapter: 3,
    verse: 16,
    startOffset: 0,
    endOffset: 12,
    color: "yellow",
    createdAt,
  });
  await dropUserTimeState(ctx, userId);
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

  // The build runs after this mutation commits, so it reads the seeded rows.
  await rebuildYearStats(ctx, userId, Date.now());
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
    let dormant = false;
    let notesOnly = false;
    if (args.tokens !== undefined) {
      const peeled = peelPreviewOnlySeedTokens(args.tokens);
      dormant = peeled.dormant;
      notesOnly = peeled.notesOnly;
      if (dormant) assertPreviewOnlyTokenAllowed(DORMANT_SLICE_1_SEED_TOKEN);
      else if (notesOnly) {
        assertPreviewOnlyTokenAllowed(NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN);
      } else assertPreviewSeedSetAllowed(process.env[PREVIEW_SEED_FLAG]);
      if (!notesOnly && (peeled.rest.length > 0 || !dormant)) {
        only = resolvePreviewSeedSet(peeled.rest);
      }
    }

    if (notesOnly) {
      await clearUserMemory(ctx, userId);
      await leaveNotesHighlightsOnly(ctx, userId, args.now);
      return {
        verseCount: 0,
        packCount: 0,
        reviewLogCount: 0,
        dueReviewCount: 0,
        learningDueCount: 0,
        verses: [],
        packs: [],
        passagePacks: [],
      };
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
    if (dormant) {
      await leaveDormantUnbackfilled(ctx, userId, args.now);
    } else {
      await startPracticeBackfill(
        ctx,
        userId,
        internal.serverClock.continuePracticeBackfill,
      );
    }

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
