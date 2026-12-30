import { mutation } from "./_generated/server";
import { v } from "convex/values";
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
import { insertVerseMemory } from "./lib/verseMemory";
import { ensurePassageHearts } from "./lib/memorize";
import { resetNoteMilestones } from "./lib/onboarding";
import { rebuildYearStats } from "./lib/yearStats";
import {
  ensurePassageDueBackfill,
  upsertPassageMemoryDue,
} from "./lib/passageDue";
import { createPlainTextNoteBody } from "./lib/noteContent";
import { assertSampleDataAllowed } from "./lib/seed/devSeedSupport";
import {
  DAY_MS,
  initialSchedule,
  isDueForLearning,
  isDueForReview,
} from "../src/lib/memory-scheduler";
import { buildPreviewMemorySeed } from "../src/lib/preview-memory-seed";
import {
  buildPreviewPassagePacks,
  previewPassageMemoryFields,
} from "../src/lib/preview-passage-seed";
import {
  peelPreviewOnlySeedTokens,
  resolvePreviewSeedSet,
} from "../src/lib/preview-seed-set";
import {
  buildYearInReviewPreviewSeed,
  listableYearFromNow,
  type YearInReviewPreviewSlideCount,
} from "../src/lib/preview-year-in-review-seed";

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
    for (const table of ["noteVerseLinks", "noteInlineVerseLinks"] as const) {
      for (const link of await ctx.db
        .query(table)
        .withIndex("by_noteId", (q) => q.eq("noteId", row._id))
        .collect()) {
        await ctx.db.delete(link._id);
      }
    }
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
  await resetNoteMilestones(ctx, userId);
  await dropUserTimeState(ctx, userId);
}

async function leaveYearInReviewSlides(
  ctx: MutationCtx,
  userId: Id<"users">,
  now: number,
  kind: YearInReviewPreviewSlideCount,
): Promise<{ book: "John"; chapter: number; verse: number }> {
  for (const row of await ctx.db
    .query("notes")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    for (const table of ["noteVerseLinks", "noteInlineVerseLinks"] as const) {
      for (const link of await ctx.db
        .query(table)
        .withIndex("by_noteId", (q) => q.eq("noteId", row._id))
        .collect()) {
        await ctx.db.delete(link._id);
      }
    }
    await ctx.db.delete(row._id);
  }
  for (const row of await ctx.db
    .query("highlights")
    .withIndex("by_userId_book_chapter", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }
  for (const row of await ctx.db
    .query("verseLinks")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(row._id);
  }

  const spec = buildYearInReviewPreviewSeed(kind, listableYearFromNow(now));
  const verseRefIds = new Map<number, Id<"verseRefs">>();
  for (const verse of new Set([
    ...spec.notes.map((n) => n.verse),
    ...spec.highlights.map((h) => h.verse),
  ])) {
    verseRefIds.set(
      verse,
      await findOrCreateVerseRefId(ctx, userId, {
        book: spec.book,
        chapter: spec.chapter,
        startVerse: verse,
        endVerse: verse,
      }),
    );
  }

  for (const note of spec.notes) {
    const createdAt = Date.parse(`${note.localDate}T12:00:00.000Z`);
    const noteId = await ctx.db.insert("notes", {
      userId,
      content: note.content,
      body: createPlainTextNoteBody(note.content),
      tags: [],
      createdAt,
      updatedAt: createdAt,
      localDate: note.localDate,
      timeZone: spec.timeZone,
    });
    const verseRefId = verseRefIds.get(note.verse);
    if (verseRefId) {
      await ctx.db.insert("noteVerseLinks", {
        userId,
        noteId,
        verseRefId,
      });
    }
  }
  for (const highlight of spec.highlights) {
    const createdAt = Date.parse(`${highlight.localDate}T12:00:00.000Z`);
    await ctx.db.insert("highlights", {
      userId,
      book: spec.book,
      chapter: spec.chapter,
      verse: highlight.verse,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      createdAt,
      localDate: highlight.localDate,
      timeZone: spec.timeZone,
    });
  }

  // Today is first-run with no verses or passages, and preview auto-seed
  // then loads the full sample once `previewSeed` leaves the URL. One
  // never-tried verse keeps Memory occupied without adding a slide.
  const keepVerse = spec.notes[0]?.verse ?? 16;
  const keepRefId =
    verseRefIds.get(keepVerse) ??
    (await findOrCreateVerseRefId(ctx, userId, {
      book: spec.book,
      chapter: spec.chapter,
      startVerse: keepVerse,
      endVerse: keepVerse,
    }));
  await insertVerseMemory(
    ctx,
    {
      userId,
      verseRefId: keepRefId,
      ...initialSchedule(now),
      inMemory: true,
      createdAt: now,
    },
    now,
  );
  await stampInMemoryBackfill(ctx, userId, now);

  await resetNoteMilestones(ctx, userId);
  // After this mutation commits, so the job reads the stamped rows.
  await rebuildYearStats(ctx, userId, now);
  return { book: spec.book, chapter: spec.chapter, verse: keepVerse };
}

async function clearUserMemory(ctx: MutationCtx, userId: Id<"users">) {
  for (const table of [
    "passageMemory",
    "passageMemoryDue",
    "userPassageDueState",
    "savedVerses",
    "userMemoryStats",
  ] as const) {
    for (const row of await ctx.db
      .query(table)
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect()) {
      await ctx.db.delete(row._id);
    }
  }
  for (const table of ["passageReviews", "verseMemoryReviews"] as const) {
    for (const row of await ctx.db
      .query(table)
      .withIndex("by_userId_createdAt", (q) => q.eq("userId", userId))
      .collect()) {
      await ctx.db.delete(row._id);
    }
  }
  for (const memory of await ctx.db
    .query("verseMemory")
    .withIndex("by_userId_dueAt", (q) => q.eq("userId", userId))
    .collect()) {
    await ctx.db.delete(memory._id);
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
  passagePacks: v.array(
    v.object({
      name: v.string(),
      howToTry: v.string(),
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
    assertSampleDataAllowed();
    const userId = await getCurrentUserId(ctx);
    let only;
    let dormant = false;
    let notesOnly = false;
    let yearInReviewSlides: YearInReviewPreviewSlideCount | null = null;
    if (args.tokens !== undefined) {
      const peeled = peelPreviewOnlySeedTokens(args.tokens);
      dormant = peeled.dormant;
      notesOnly = peeled.notesOnly;
      yearInReviewSlides = peeled.yearInReviewSlides;
      if (
        !notesOnly &&
        yearInReviewSlides === null &&
        (peeled.rest.length > 0 || !dormant)
      ) {
        only = resolvePreviewSeedSet(peeled.rest);
      }
    }

    if (yearInReviewSlides !== null) {
      await clearUserMemory(ctx, userId);
      const keep = await leaveYearInReviewSlides(
        ctx,
        userId,
        args.now,
        yearInReviewSlides,
      );
      return {
        verseCount: 1,
        packCount: 0,
        dueReviewCount: 0,
        learningDueCount: 0,
        verses: [
          {
            id: "year-in-review-keep-memory",
            label: "Up next · not started",
            howToTry:
              "Leave this verse in Memory so a later visit does not load the full sample.",
            book: keep.book,
            chapter: keep.chapter,
            startVerse: keep.verse,
            endVerse: keep.verse,
          },
        ],
        passagePacks: [],
      };
    }

    if (notesOnly) {
      await clearUserMemory(ctx, userId);
      await leaveNotesHighlightsOnly(ctx, userId, args.now);
      return {
        verseCount: 0,
        packCount: 0,
        dueReviewCount: 0,
        learningDueCount: 0,
        verses: [],
        passagePacks: [],
      };
    }

    const tzOffsetMinutes =
      args.tzOffsetMinutes ?? new Date(args.now).getTimezoneOffset();
    const plan = buildPreviewMemorySeed(args.now, only);
    const passagePacks = buildPreviewPassagePacks(
      args.now,
      tzOffsetMinutes,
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

      const memoryId = await insertVerseMemory(
        ctx,
        {
          userId,
          verseRefId,
          ...verse.schedule,
          lastReviewedAt: verse.lastReviewedAt,
          inMemory: verse.inMemory,
          createdAt: args.now,
        },
        args.now,
      );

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
        await upsertPassageMemoryDue(ctx, passageRow);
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
      passagePacks: passagePacks.map((pack) => ({
        name: pack.name,
        howToTry: pack.howToTry,
      })),
    };
  },
});
