import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v, type Infer } from "convex/values";
import { ensurePassageDueBackfill } from "./lib/passageDue";
import { freezeScopePacksForUser } from "./lib/freezeScopePacks";
import { recountNoteMilestonesPage } from "./lib/onboarding";
import {
  backfillInMemoryForUser,
  checkInMemoryInvariantForUser,
  hasInMemoryBackfill,
  type InMemoryInvariantReport,
} from "./lib/inMemoryBackfill";
import { hasPracticeLogs, startPracticeBackfill } from "./lib/practiceBackfill";
import { readUserTimeState } from "./lib/dayStamp";
import { buildMissingYears } from "./lib/yearStats";

const REVIEW_MINIMUM_JOB = "recheckListedYearsForReviewMinimum";
const REVIEW_MINIMUM_BATCH_SIZE = 50;

const DEFAULT_BACKFILL_BATCH_SIZE = 200;
// One user per transaction: a user's backfill reads every row they own, so
// batching users can push a transaction past Convex's read limits.
const IN_MEMORY_BACKFILL_BATCH_SIZE = 1;
const IN_MEMORY_CHECK_BATCH_SIZE = 25;
const MAX_IN_MEMORY_CHECK_SAMPLES = 20;
// One user per transaction: freezing reads every in-Memory verse they own.
const FREEZE_SCOPE_PACKS_BATCH_SIZE = 1;
// Each user costs a few small row reads and one scheduled job per missing year.
const YEAR_STATS_BACKFILL_BATCH_SIZE = 50;

/**
 * Backfill the denormalized `verseMemory.isHearted` flag from the canonical
 * `savedVerses` table in bounded batches. Each invocation paginates a single
 * batch, then self-schedules the next one (`ctx.scheduler.runAfter(0, ...)`)
 * until the table is exhausted. Idempotent; runs globally across all users,
 * so it is an `internalMutation` — kick it off from the Convex dashboard or
 * `convex run` with no args.
 */
export const backfillVerseMemoryIsHearted = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    scannedSoFar: v.optional(v.number()),
    patchedSoFar: v.optional(v.number()),
    unchangedSoFar: v.optional(v.number()),
  },
  returns: v.object({
    batchScanned: v.number(),
    batchPatched: v.number(),
    batchUnchanged: v.number(),
    totalScanned: v.number(),
    totalPatched: v.number(),
    totalUnchanged: v.number(),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const batchSize = args.batchSize ?? DEFAULT_BACKFILL_BATCH_SIZE;

    const { page, isDone, continueCursor } = await ctx.db
      .query("verseMemory")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    let patched = 0;
    let unchanged = 0;

    for (const row of page) {
      const saved = await ctx.db
        .query("savedVerses")
        .withIndex("by_userId_verseRefId", (q) =>
          q.eq("userId", row.userId).eq("verseRefId", row.verseRefId),
        )
        .unique();
      const isHearted = saved !== null;
      if (row.isHearted === isHearted) {
        unchanged += 1;
        continue;
      }
      await ctx.db.patch(row._id, { isHearted });
      patched += 1;
    }

    const totalScanned = (args.scannedSoFar ?? 0) + page.length;
    const totalPatched = (args.patchedSoFar ?? 0) + patched;
    const totalUnchanged = (args.unchangedSoFar ?? 0) + unchanged;

    if (!isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.backfillVerseMemoryIsHearted,
        {
          cursor: continueCursor,
          batchSize: args.batchSize,
          scannedSoFar: totalScanned,
          patchedSoFar: totalPatched,
          unchangedSoFar: totalUnchanged,
        },
      );
    }

    return {
      batchScanned: page.length,
      batchPatched: patched,
      batchUnchanged: unchanged,
      totalScanned,
      totalPatched,
      totalUnchanged,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

/**
 * Rebuild denormalized `userMemoryStats` from in-Memory `verseMemory` rows.
 * Patches the existing row so `inMemoryBackfilledAt` survives. Counts from
 * scratch and changes no `verseMemory` row, so it doesn't use
 * `patchVerseMemory`.
 */
export const backfillUserMemoryStats = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    scannedSoFar: v.optional(v.number()),
  },
  returns: v.object({
    batchScanned: v.number(),
    totalScanned: v.number(),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const batchSize = args.batchSize ?? DEFAULT_BACKFILL_BATCH_SIZE;

    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    for (const user of page) {
      const existing = await ctx.db
        .query("userMemoryStats")
        .withIndex("by_userId", (q) => q.eq("userId", user._id))
        .unique();

      const inMemory = await ctx.db
        .query("verseMemory")
        .withIndex("by_userId_inMemory", (q) =>
          q.eq("userId", user._id).eq("inMemory", true),
        )
        .collect();

      const counts = {
        new: 0,
        learning: 0,
        reviewing: 0,
        mastered: 0,
        total: 0,
      };
      for (const row of inMemory) {
        counts[row.status] += 1;
        counts.total += 1;
      }

      if (existing) {
        await ctx.db.patch(existing._id, { ...counts, updatedAt: now });
      } else {
        await ctx.db.insert("userMemoryStats", {
          userId: user._id,
          ...counts,
          updatedAt: now,
        });
      }
    }

    const totalScanned = (args.scannedSoFar ?? 0) + page.length;

    if (!isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.backfillUserMemoryStats,
        {
          cursor: continueCursor,
          batchSize: args.batchSize,
          scannedSoFar: totalScanned,
        },
      );
    }

    return {
      batchScanned: page.length,
      totalScanned,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

/**
 * Write skinny `passageMemoryDue` rows for every `passageMemory` document so
 * due/forecast/list queries stop collecting fat `pieces` arrays.
 */
export const backfillPassageMemoryDue = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    scannedSoFar: v.optional(v.number()),
  },
  returns: v.object({
    batchScanned: v.number(),
    totalScanned: v.number(),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const batchSize = args.batchSize ?? DEFAULT_BACKFILL_BATCH_SIZE;

    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    for (const user of page) {
      await ensurePassageDueBackfill(ctx, user._id, now);
    }

    const totalScanned = (args.scannedSoFar ?? 0) + page.length;

    if (!isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.backfillPassageMemoryDue,
        {
          cursor: continueCursor,
          batchSize: args.batchSize,
          scannedSoFar: totalScanned,
        },
      );
    }

    return {
      batchScanned: page.length,
      totalScanned,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

const freezeScopePacksTotalsValidator = v.object({
  usersScanned: v.number(),
  packsFrozen: v.number(),
  packsKept: v.number(),
  versesListed: v.number(),
});

/**
 * Stop scope packs from collecting verses by range: every scope pack that
 * isn't a passage becomes a custom pack listing the in-Memory verses its
 * scope holds now (see `freezeScopePacksForUser`). Self-schedules through
 * the users table; safe to run twice.
 */
export const freezeScopePacks = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    totals: v.optional(freezeScopePacksTotalsValidator),
  },
  returns: v.object({
    totals: freezeScopePacksTotalsValidator,
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({
        cursor: args.cursor ?? null,
        numItems: args.batchSize ?? FREEZE_SCOPE_PACKS_BATCH_SIZE,
      });

    const totals = {
      ...(args.totals ?? {
        usersScanned: 0,
        packsFrozen: 0,
        packsKept: 0,
        versesListed: 0,
      }),
    };
    for (const user of page) {
      const counts = await freezeScopePacksForUser(ctx, user._id, now);
      totals.usersScanned += 1;
      totals.packsFrozen += counts.packsFrozen;
      totals.packsKept += counts.packsKept;
      totals.versesListed += counts.versesListed;
    }

    if (isDone) {
      console.log("freezeScopePacks done", totals);
    } else {
      await ctx.scheduler.runAfter(0, internal.migrations.freezeScopePacks, {
        cursor: continueCursor,
        batchSize: args.batchSize,
        totals,
      });
    }

    return {
      totals,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

const noteMilestonesTotalsValidator = v.object({
  usersBuilt: v.number(),
  usersSkipped: v.number(),
  pages: v.number(),
});

/**
 * Build `userOnboardingMilestones` for every user, so the app shell can show
 * the tutorial from one row. Runs one note page (`NOTE_RECOUNT_PAGE_SIZE`)
 * per transaction: a user with more notes keeps the same users cursor until
 * their row is complete, then the walk moves on. Users with a complete row
 * are skipped, so reruns are cheap and safe alongside the app's own
 * `onboarding.ensureNoteMilestones`.
 *
 * Kicked off by `scripts/vercel-build.sh` after each Convex deploy. To rerun:
 * `pnpm exec convex run migrations:backfillNoteMilestones '{}' --prod`
 * (or `--preview-name <name>` for a preview deployment).
 */
export const backfillNoteMilestones = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    totals: v.optional(noteMilestonesTotalsValidator),
  },
  returns: v.object({
    totals: noteMilestonesTotalsValidator,
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const cursor = args.cursor ?? null;
    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({ cursor, numItems: 1 });

    const totals = {
      ...(args.totals ?? { usersBuilt: 0, usersSkipped: 0, pages: 0 }),
    };
    let userDone = true;
    for (const user of page) {
      const row = await ctx.db
        .query("userOnboardingMilestones")
        .withIndex("by_userId", (q) => q.eq("userId", user._id))
        .unique();
      if (row?.builtAt !== undefined) {
        totals.usersSkipped += 1;
        continue;
      }
      userDone = await recountNoteMilestonesPage(ctx, user._id);
      totals.pages += 1;
      if (userDone) totals.usersBuilt += 1;
    }
    console.log("backfillNoteMilestones batch", totals);

    const allDone = isDone && userDone;
    if (allDone) {
      console.log("backfillNoteMilestones done", totals);
    } else {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.backfillNoteMilestones,
        { cursor: userDone ? continueCursor : cursor, totals },
      );
    }
    return { totals, isDone: allDone };
  },
});

const yearStatsTotalsValidator = v.object({
  users: v.number(),
  yearsStarted: v.number(),
});

/**
 * Build the `userYearStats` rows each user is missing, up to the newest year
 * with a recap (this year in December, otherwise last year). Each batch only
 * schedules its users' builds, which read history a page at a time. Built
 * years are never touched, so reruns are cheap and final numbers stay final.
 *
 * Kicked off by `scripts/vercel-build.sh` after each Convex deploy. To rerun:
 * `pnpm exec convex run migrations:backfillYearStats '{}' --prod`
 * Everyone is built once a rerun logs `yearsStarted: 0`.
 */
export const backfillYearStats = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    totals: v.optional(yearStatsTotalsValidator),
  },
  returns: v.object({
    totals: yearStatsTotalsValidator,
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({
        cursor: args.cursor ?? null,
        numItems: YEAR_STATS_BACKFILL_BATCH_SIZE,
      });

    const now = Date.now();
    const totals = { ...(args.totals ?? { users: 0, yearsStarted: 0 }) };
    for (const user of page) {
      totals.users += 1;
      totals.yearsStarted += await buildMissingYears(ctx, user, now);
    }

    if (isDone) {
      console.log("backfillYearStats done", totals);
    } else {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillYearStats, {
        cursor: continueCursor,
        totals,
      });
    }
    return { totals, isDone };
  },
});

const reviewMinimumTotalsValidator = v.object({
  rows: v.number(),
  yearsStarted: v.number(),
});

/**
 * Recheck listed years against the 3-of-12 minimum, once. Hide-only: saved
 * counts stay. A `jobCompletions` row records that this deploy kickoff has
 * finished, so later deploys skip it. Safe to rerun with `{ force: true }`.
 *
 * Kicked off by `scripts/vercel-build.sh` after each Convex deploy.
 */
export const recheckListedYearsForReviewMinimum = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    totals: v.optional(reviewMinimumTotalsValidator),
    force: v.optional(v.boolean()),
  },
  returns: v.object({
    totals: reviewMinimumTotalsValidator,
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const cursor = args.cursor ?? null;
    if (cursor === null && args.force !== true) {
      const done = await ctx.db
        .query("jobCompletions")
        .withIndex("by_name", (q) => q.eq("name", REVIEW_MINIMUM_JOB))
        .unique();
      if (done) {
        return {
          totals: args.totals ?? { rows: 0, yearsStarted: 0 },
          isDone: true,
        };
      }
    }

    const { page, isDone, continueCursor } = await ctx.db
      .query("userYearStats")
      .paginate({
        cursor,
        numItems: REVIEW_MINIMUM_BATCH_SIZE,
      });

    const totals = { ...(args.totals ?? { rows: 0, yearsStarted: 0 }) };
    for (const row of page) {
      totals.rows += 1;
      if (!row.hasActivity) continue;
      await ctx.scheduler.runAfter(0, internal.yearStats.buildYear, {
        userId: row.userId,
        year: row.year,
        onlyHideIfEmpty: true,
      });
      totals.yearsStarted += 1;
    }

    if (isDone) {
      const existing = await ctx.db
        .query("jobCompletions")
        .withIndex("by_name", (q) => q.eq("name", REVIEW_MINIMUM_JOB))
        .unique();
      if (!existing) {
        await ctx.db.insert("jobCompletions", {
          name: REVIEW_MINIMUM_JOB,
          completedAt: Date.now(),
        });
      }
      console.log("recheckListedYearsForReviewMinimum done", totals);
    } else {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.recheckListedYearsForReviewMinimum,
        { cursor: continueCursor, totals, force: args.force },
      );
    }
    return { totals, isDone };
  },
});

const inMemoryTotalsValidator = v.object({
  usersBackfilled: v.number(),
  usersSkipped: v.number(),
  rows: v.number(),
  inMemory: v.number(),
  heartedOnly: v.number(),
  changed: v.number(),
  passageHeartsCreated: v.number(),
  passageHeartsLinked: v.number(),
});

type InMemoryTotals = Infer<typeof inMemoryTotalsValidator>;

const EMPTY_IN_MEMORY_TOTALS: InMemoryTotals = {
  usersBackfilled: 0,
  usersSkipped: 0,
  rows: 0,
  inMemory: 0,
  heartedOnly: 0,
  changed: 0,
  passageHeartsCreated: 0,
  passageHeartsLinked: 0,
};

function addInMemoryTotals(
  a: InMemoryTotals,
  b: InMemoryTotals,
): InMemoryTotals {
  const sum = { ...a };
  for (const key of Object.keys(sum) as (keyof InMemoryTotals)[]) {
    sum[key] += b[key];
  }
  return sum;
}

/**
 * Derive `verseMemory.inMemory`, create passage hearts, and rebuild
 * `userMemoryStats` from the in-Memory set for every user, in batches of
 * users that self-schedule until the table is exhausted. Logs counts per
 * batch and for the whole run.
 *
 * Users already stamped with `inMemoryBackfilledAt` are skipped, so it is
 * safe to run twice (the app also runs it lazily per user through
 * `verseMemory.ensureInMemoryBackfill`). Within a user, only rows whose
 * `inMemory` is unset are derived. `force` re-derives stamped users and every
 * row, which undoes any stop or passage absorb made since their last backfill.
 */
export const backfillInMemory = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    force: v.optional(v.boolean()),
    totals: v.optional(inMemoryTotalsValidator),
  },
  returns: v.object({
    batch: inMemoryTotalsValidator,
    totals: inMemoryTotalsValidator,
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const batchSize = args.batchSize ?? IN_MEMORY_BACKFILL_BATCH_SIZE;

    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({ cursor: args.cursor ?? null, numItems: batchSize });

    let batch = EMPTY_IN_MEMORY_TOTALS;
    for (const user of page) {
      if (!args.force && (await hasInMemoryBackfill(ctx, user._id))) {
        batch = { ...batch, usersSkipped: batch.usersSkipped + 1 };
        continue;
      }
      const counts = await backfillInMemoryForUser(ctx, user._id, now, {
        force: args.force,
      });
      batch = addInMemoryTotals(batch, {
        usersBackfilled: 1,
        usersSkipped: 0,
        ...counts,
      });
    }

    const totals = addInMemoryTotals(
      args.totals ?? EMPTY_IN_MEMORY_TOTALS,
      batch,
    );
    console.log("backfillInMemory batch", batch);

    if (isDone) {
      console.log("backfillInMemory done", totals);
    } else {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillInMemory, {
        cursor: continueCursor,
        batchSize: args.batchSize,
        force: args.force,
        totals,
      });
    }

    return {
      batch,
      totals,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

/**
 * Count in-Memory verses that no heart contains and active passages missing a
 * passage heart. Pass `userId` to check one user; otherwise page through users
 * with `cursor` until `isDone`. Every count but the scanned totals should be 0.
 */
export const checkInMemoryInvariant = internalQuery({
  args: {
    userId: v.optional(v.id("users")),
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  returns: v.object({
    usersScanned: v.number(),
    inMemoryRows: v.number(),
    inMemoryWithoutHeart: v.number(),
    activePassages: v.number(),
    passagesWithoutHeart: v.number(),
    uncoveredVerseMemoryIds: v.array(v.id("verseMemory")),
    passageMemoryIdsWithoutHeart: v.array(v.id("passageMemory")),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    let userIds: Id<"users">[];
    let isDone = true;
    let continueCursor: string | null = null;

    if (args.userId) {
      userIds = [args.userId];
    } else {
      const result = await ctx.db.query("users").paginate({
        cursor: args.cursor ?? null,
        numItems: args.batchSize ?? IN_MEMORY_CHECK_BATCH_SIZE,
      });
      userIds = result.page.map((user) => user._id);
      isDone = result.isDone;
      continueCursor = result.isDone ? null : result.continueCursor;
    }

    const reports: InMemoryInvariantReport[] = [];
    for (const userId of userIds) {
      reports.push(await checkInMemoryInvariantForUser(ctx, userId));
    }

    const uncovered = reports.flatMap(
      (report) => report.uncoveredVerseMemoryIds,
    );
    const withoutHeart = reports.flatMap(
      (report) => report.passageMemoryIdsWithoutHeart,
    );
    return {
      usersScanned: userIds.length,
      inMemoryRows: reports.reduce((sum, r) => sum + r.inMemoryRows, 0),
      inMemoryWithoutHeart: uncovered.length,
      activePassages: reports.reduce((sum, r) => sum + r.activePassages, 0),
      passagesWithoutHeart: withoutHeart.length,
      uncoveredVerseMemoryIds: uncovered.slice(0, MAX_IN_MEMORY_CHECK_SAMPLES),
      passageMemoryIdsWithoutHeart: withoutHeart.slice(
        0,
        MAX_IN_MEMORY_CHECK_SAMPLES,
      ),
      isDone,
      continueCursor,
    };
  },
});

const PRACTICE_DAYS_BACKFILL_BATCH_SIZE = 1;
const PRACTICE_DAYS_CHECK_BATCH_SIZE = 25;
const MAX_PRACTICE_BACKFILL_SAMPLES = 8;

const practiceDaysTotalsValidator = v.object({
  scanned: v.number(),
  started: v.number(),
  skipped: v.number(),
});

type PracticeDaysTotals = Infer<typeof practiceDaysTotalsValidator>;

const EMPTY_PRACTICE_DAYS_TOTALS: PracticeDaysTotals = {
  scanned: 0,
  started: 0,
  skipped: 0,
};

/**
 * Finish the per-person practice-day backfill for every user who does not yet
 * have `practiceBackfilledAt`. One user per transaction by default (a user's
 * backfill may read every log they own). Users with practice logs are dated
 * in UTC; users with none are marked done without a legacy zone. Idempotent.
 *
 * Kicked off by `scripts/vercel-build.sh` after each Convex deploy. To rerun:
 * `pnpm exec convex run migrations:backfillPracticeDays '{}' --prod`
 * Confirm with `migrations:checkPracticeBackfill` until `isDone` and
 * `notBackfilled` is 0 on every page.
 */
export const backfillPracticeDays = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
    totals: v.optional(practiceDaysTotalsValidator),
  },
  returns: v.object({
    totals: practiceDaysTotalsValidator,
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("users")
      .paginate({
        cursor: args.cursor ?? null,
        numItems: args.batchSize ?? PRACTICE_DAYS_BACKFILL_BATCH_SIZE,
      });

    const totals = { ...(args.totals ?? EMPTY_PRACTICE_DAYS_TOTALS) };
    const nextStep = internal.serverClock.continuePracticeBackfill;
    for (const user of page) {
      totals.scanned += 1;
      const existing = await readUserTimeState(ctx, user._id);
      if (existing?.practiceBackfilledAt !== undefined) {
        totals.skipped += 1;
        continue;
      }
      await startPracticeBackfill(ctx, user._id, nextStep);
      totals.started += 1;
    }
    console.log("backfillPracticeDays batch", totals);

    if (isDone) {
      console.log("backfillPracticeDays done", totals);
    } else {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.backfillPracticeDays,
        {
          cursor: continueCursor,
          batchSize: args.batchSize,
          totals,
        },
      );
    }

    return {
      totals,
      isDone,
      continueCursor: isDone ? null : continueCursor,
    };
  },
});

/**
 * Count users the practice-day backfill has not finished. Page with `cursor`
 * until `isDone`. Done means `notBackfilled` is 0 on every page.
 */
export const checkPracticeBackfill = internalQuery({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    batchSize: v.optional(v.number()),
  },
  returns: v.object({
    usersScanned: v.number(),
    notBackfilled: v.number(),
    notBackfilledWithPracticeLogs: v.number(),
    sampleNotBackfilled: v.array(v.id("users")),
    sampleNotBackfilledWithPracticeLogs: v.array(v.id("users")),
    isDone: v.boolean(),
    continueCursor: v.union(v.string(), v.null()),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db.query("users").paginate({
      cursor: args.cursor ?? null,
      numItems: args.batchSize ?? PRACTICE_DAYS_CHECK_BATCH_SIZE,
    });
    const sampleNotBackfilled: Id<"users">[] = [];
    const sampleNotBackfilledWithPracticeLogs: Id<"users">[] = [];
    let notBackfilled = 0;
    let notBackfilledWithPracticeLogs = 0;

    for (const user of result.page) {
      const state = await readUserTimeState(ctx, user._id);
      if (state?.practiceBackfilledAt !== undefined) continue;
      notBackfilled += 1;
      if (sampleNotBackfilled.length < MAX_PRACTICE_BACKFILL_SAMPLES) {
        sampleNotBackfilled.push(user._id);
      }
      if (await hasPracticeLogs(ctx, user._id)) {
        notBackfilledWithPracticeLogs += 1;
        if (
          sampleNotBackfilledWithPracticeLogs.length <
          MAX_PRACTICE_BACKFILL_SAMPLES
        ) {
          sampleNotBackfilledWithPracticeLogs.push(user._id);
        }
      }
    }

    return {
      usersScanned: result.page.length,
      notBackfilled,
      notBackfilledWithPracticeLogs,
      sampleNotBackfilled,
      sampleNotBackfilledWithPracticeLogs,
      isDone: result.isDone,
      continueCursor: result.isDone ? null : result.continueCursor,
    };
  },
});

/**
 * Delete every saved Study session, a batch at a time. Study was removed, and
 * these rows hold only a name and which books and tags were picked. Once this
 * has run on production, the table, its step in `lib/deleteAccount.ts` and
 * this function can go.
 */
export const clearStudySessions = internalMutation({
  args: {},
  returns: v.object({ deleted: v.number(), isDone: v.boolean() }),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("studySessions")
      .take(DEFAULT_BACKFILL_BATCH_SIZE);
    for (const row of rows) await ctx.db.delete(row._id);
    const isDone = rows.length < DEFAULT_BACKFILL_BATCH_SIZE;
    if (!isDone) {
      await ctx.scheduler.runAfter(
        0,
        internal.migrations.clearStudySessions,
        {},
      );
    }
    return { deleted: rows.length, isDone };
  },
});
