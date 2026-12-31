import { ConvexError } from "convex/values";
import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import {
  fillMissingDays,
  get,
  isAllowed,
  recordVisit,
  seedPreviewHistory,
} from "../../convex/adminStats";
import { ADMIN_EMAIL_ENV } from "../../convex/lib/auth";
import {
  ADMIN_STATS_LAUNCH_JOB,
  PRODUCTION_CONVEX_CLOUD_URL,
  isPreviewAdminStatsFlagHonored,
} from "../../convex/lib/adminStats";
import {
  PREVIEW_ADMIN_STATS_FLAG,
  SAMPLE_DATA_FLAG,
} from "../../convex/lib/seed/devSeedSupport";
import crons from "../../convex/crons";
import { backfillAdminStats } from "../../convex/migrations";
import { deleteMyAccount, deleteUserData } from "../../convex/users";
import {
  pacificDateKey,
  shiftPacificDate,
  startOfPacificDate,
} from "./admin-stats";
import {
  createFakeConvexCtx,
  handlerOf,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";

const ADMIN_EMAIL = "stats-admin@users.test";
const OTHER_EMAIL = "other-user@users.test";
const NOW = Date.parse("2026-12-30T18:00:00Z");

const isAllowedFn = handlerOf(isAllowed);
const getFn = handlerOf(get);
const recordVisitFn = handlerOf(recordVisit);
const fillFn = handlerOf(fillMissingDays);
const backfillFn = handlerOf(backfillAdminStats);
const seedFn = handlerOf(seedPreviewHistory);
const deleteAccountFn = handlerOf(deleteMyAccount);
const deleteDataFn = handlerOf(deleteUserData);

async function insertUser(
  fake: FakeConvexCtx,
  options: {
    email?: string;
    google?: boolean;
    anonymous?: boolean;
    createdAt?: number;
  } = {},
): Promise<Id<"users">> {
  const userId: Id<"users"> = await fake.ctx.db.insert("users", {
    email: options.email,
    isAnonymous: options.anonymous === true,
  });
  if (options.createdAt !== undefined) {
    fake.setCreationTime(userId, options.createdAt);
  }
  if (options.google) {
    await fake.ctx.db.insert("authAccounts", {
      userId,
      provider: "google",
      providerAccountId: "google-1",
    });
  }
  if (options.anonymous) {
    await fake.ctx.db.insert("authAccounts", {
      userId,
      provider: "anonymous",
      providerAccountId: "anon-1",
    });
  }
  return userId;
}

async function asAdmin(fake: FakeConvexCtx): Promise<Id<"users">> {
  const userId = await insertUser(fake, { email: ADMIN_EMAIL, google: true });
  fake.signIn(userId);
  return userId;
}

function emptyStats(day: string, extra: Record<string, unknown> = {}) {
  return {
    day,
    ready: true,
    signups: 0,
    notes: 0,
    highlights: 0,
    verseLinks: 0,
    practiceTries: 0,
    versesMemorized: 0,
    versesMastered: 0,
    passagesMemorized: 0,
    passagesMastered: 0,
    activeUserIds: [],
    practiceUserIds: [],
    ...extra,
  };
}

async function drain(fake: FakeConvexCtx): Promise<void> {
  while (fake.scheduled.length > 0) {
    const job = fake.scheduled.shift();
    if (!job) break;
    const [, ref, args] = job as [unknown, unknown, object];
    const name = getFunctionName(ref as never);
    if (name === "adminStats:fillMissingDays") {
      await fillFn(fake.ctx, args);
    } else if (name === "migrations:backfillAdminStats") {
      await backfillFn(fake.ctx, args);
    } else if (name === "users:deleteUserData") {
      await deleteDataFn(fake.ctx, args);
    } else {
      throw new Error(`unexpected scheduled ${name}`);
    }
  }
}

describe("admin stats access (A7)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses when the env var is unset, the user is signed out, or the email mismatches", async () => {
    vi.stubEnv(ADMIN_EMAIL_ENV, undefined);
    const unset = createFakeConvexCtx();
    const admin = await insertUser(unset, { email: ADMIN_EMAIL, google: true });
    unset.signIn(admin);
    expect(await isAllowedFn(unset.ctx, {})).toBe(false);

    vi.stubEnv(ADMIN_EMAIL_ENV, ADMIN_EMAIL);
    const signedOut = createFakeConvexCtx();
    expect(await isAllowedFn(signedOut.ctx, {})).toBe(false);
    await expect(
      getFn(signedOut.ctx, { grouping: "week", now: NOW }),
    ).rejects.toBeInstanceOf(ConvexError);

    const other = createFakeConvexCtx();
    const user = await insertUser(other, { email: OTHER_EMAIL, google: true });
    other.signIn(user);
    expect(await isAllowedFn(other.ctx, {})).toBe(false);
    await expect(
      getFn(other.ctx, { grouping: "week", now: NOW }),
    ).rejects.toBeInstanceOf(ConvexError);
  });

  it("allows the Google admin whose email matches, ignoring case", async () => {
    vi.stubEnv(ADMIN_EMAIL_ENV, ADMIN_EMAIL.toUpperCase());
    const fake = createFakeConvexCtx();
    await asAdmin(fake);
    expect(await isAllowedFn(fake.ctx, {})).toBe(true);
  });

  it("refuses an anonymous user even when the email would match", async () => {
    vi.stubEnv(ADMIN_EMAIL_ENV, ADMIN_EMAIL);
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, {
      email: ADMIN_EMAIL,
      anonymous: true,
    });
    fake.signIn(user);
    expect(await isAllowedFn(fake.ctx, {})).toBe(false);
  });

  it("refuses the preview flag on a production deployment even if both flags are on", async () => {
    vi.stubEnv(PREVIEW_ADMIN_STATS_FLAG, "1");
    vi.stubEnv(SAMPLE_DATA_FLAG, "1");
    vi.stubEnv("CONVEX_CLOUD_URL", PRODUCTION_CONVEX_CLOUD_URL);
    expect(isPreviewAdminStatsFlagHonored()).toBe(false);
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, { anonymous: true });
    fake.signIn(user);
    expect(await isAllowedFn(fake.ctx, {})).toBe(false);
    await expect(
      getFn(fake.ctx, { grouping: "week", now: NOW }),
    ).rejects.toBeInstanceOf(ConvexError);
  });

  it("refuses the preview admin-stats flag when the preview-seed flag is off", async () => {
    vi.stubEnv(PREVIEW_ADMIN_STATS_FLAG, "1");
    vi.stubEnv(SAMPLE_DATA_FLAG, undefined);
    vi.stubEnv("CONVEX_CLOUD_URL", "https://preview-stats.convex.cloud");
    expect(isPreviewAdminStatsFlagHonored()).toBe(false);
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, { anonymous: true });
    fake.signIn(user);
    expect(await isAllowedFn(fake.ctx, {})).toBe(false);
  });

  it("refuses the preview flags when CONVEX_CLOUD_URL is missing", () => {
    vi.stubEnv(PREVIEW_ADMIN_STATS_FLAG, "1");
    vi.stubEnv(SAMPLE_DATA_FLAG, "1");
    expect(isPreviewAdminStatsFlagHonored()).toBe(false);
  });

  it("allows the anonymous preview user only when both preview flags are on", async () => {
    vi.stubEnv(PREVIEW_ADMIN_STATS_FLAG, "1");
    vi.stubEnv(SAMPLE_DATA_FLAG, "1");
    vi.stubEnv("CONVEX_CLOUD_URL", "https://preview-stats.convex.cloud");
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, { anonymous: true });
    fake.signIn(user);
    expect(await isAllowedFn(fake.ctx, {})).toBe(true);
  });
});

describe("admin stats get (A3, A6)", () => {
  beforeEach(() => {
    vi.stubEnv(ADMIN_EMAIL_ENV, ADMIN_EMAIL);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads only saved daily rows", async () => {
    const fake = createFakeConvexCtx();
    await asAdmin(fake);
    await fake.ctx.db.insert("jobCompletions", {
      name: ADMIN_STATS_LAUNCH_JOB,
      completedAt: startOfPacificDate("2026-12-01"),
    });
    await fake.ctx.db.insert(
      "adminDailyStats",
      emptyStats("2026-12-29", { notes: 4, activeUserIds: ["users:1"] }),
    );
    fake.reads.length = 0;
    const result = (await getFn(fake.ctx, { grouping: "day", now: NOW })) as {
      periods: unknown[];
    };
    expect(result.periods).toEqual([
      expect.objectContaining({ key: "2026-12-29", notes: 4, activeUsers: 1 }),
    ]);
    expect(fake.reads.filter((name) => name === "notes")).toEqual([]);
    expect(fake.reads.filter((name) => name === "users")).toEqual([]);
    expect(fake.reads).toContain("adminDailyStats");
  });

  it("hides rows that are not ready yet", async () => {
    const fake = createFakeConvexCtx();
    await asAdmin(fake);
    await fake.ctx.db.insert(
      "adminDailyStats",
      emptyStats("2026-12-28", { ready: false, notes: 9 }),
    );
    await fake.ctx.db.insert(
      "adminDailyStats",
      emptyStats("2026-12-29", { notes: 1 }),
    );
    const result = (await getFn(fake.ctx, { grouping: "day", now: NOW })) as {
      periods: { key: string }[];
    };
    expect(result.periods.map((period) => period.key)).toEqual(["2026-12-29"]);
  });
});

describe("visits (A8)", () => {
  it("writes one visit per person per Pacific day, including the admin", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const fake = createFakeConvexCtx();
    const admin = await insertUser(fake, { email: ADMIN_EMAIL, google: true });
    fake.signIn(admin);
    await recordVisitFn(fake.ctx, {});
    await recordVisitFn(fake.ctx, {});
    expect(fake.rows("adminDailyVisits")).toHaveLength(1);

    const other = await insertUser(fake, { email: OTHER_EMAIL, google: true });
    fake.signIn(other);
    await recordVisitFn(fake.ctx, {});
    expect(fake.rows("adminDailyVisits")).toHaveLength(2);

    const nextDay = startOfPacificDate(
      shiftPacificDate(pacificDateKey(NOW), 1),
    );
    vi.setSystemTime(nextDay);
    fake.signIn(admin);
    await recordVisitFn(fake.ctx, {});
    expect(fake.rows("adminDailyVisits")).toHaveLength(3);
    vi.useRealTimers();
  });

  it("writes nothing when signed out", async () => {
    const fake = createFakeConvexCtx();
    await recordVisitFn(fake.ctx, {});
    expect(fake.rows("adminDailyVisits")).toEqual([]);
  });
});

describe("backfill and nightly (A5)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.stubEnv(ADMIN_EMAIL_ENV, ADMIN_EMAIL);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("matches stored dates, skips imported notes, and stays idempotent", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, {
      email: OTHER_EMAIL,
      createdAt: startOfPacificDate("2026-12-20") + 12 * 3_600_000,
    });
    await fake.ctx.db.insert("notes", {
      userId: user,
      content: "written",
      tags: [],
      createdAt: startOfPacificDate("2026-12-21") + 1,
      updatedAt: startOfPacificDate("2026-12-21") + 1,
    });
    await fake.ctx.db.insert("notes", {
      userId: user,
      content: "imported",
      tags: [],
      createdAt: startOfPacificDate("2026-12-21") + 2,
      updatedAt: startOfPacificDate("2026-12-21") + 2,
      imported: true,
    });
    await fake.ctx.db.insert("notes", {
      userId: user,
      content: "today",
      tags: [],
      createdAt: NOW,
      updatedAt: NOW,
    });

    await backfillFn(fake.ctx, {});
    await drain(fake);
    const first = fake
      .rows("adminDailyStats")
      .find((row) => row.day === "2026-12-21");
    expect(first).toMatchObject({ notes: 1, ready: true });
    expect(
      fake
        .rows("adminDailyStats")
        .find((row) => row.day === pacificDateKey(NOW)),
    ).toBeUndefined();

    await backfillFn(fake.ctx, {});
    await drain(fake);
    const again = fake
      .rows("adminDailyStats")
      .find((row) => row.day === "2026-12-21");
    expect(again).toMatchObject({ notes: 1 });
  });

  it("does not start a second chain while a backfill is running", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("jobCompletions", {
      name: "backfillAdminStats",
      completedAt: 0,
      progress: { table: "notes", cursor: null, running: true },
    });
    const first = (await backfillFn(fake.ctx, {})) as { isDone: boolean };
    expect(first.isDone).toBe(false);
    expect(fake.scheduled).toHaveLength(1);
    const second = (await backfillFn(fake.ctx, {})) as { isDone: boolean };
    expect(second.isDone).toBe(false);
    expect(fake.scheduled).toHaveLength(2);
    await backfillFn(fake.ctx, { table: "users", cursor: "old" });
    expect(
      fake
        .rows("jobCompletions")
        .find((row) => row.name === "backfillAdminStats")?.progress,
    ).toMatchObject({ table: "notes" });
  });

  it("adds launch day once on the next nightly run and catches up a missed night", async () => {
    const fake = createFakeConvexCtx();
    const launch = startOfPacificDate("2026-12-28");
    await fake.ctx.db.insert("jobCompletions", {
      name: ADMIN_STATS_LAUNCH_JOB,
      completedAt: launch,
    });
    await fake.ctx.db.insert("notes", {
      userId: await insertUser(fake),
      content: "launch",
      tags: [],
      createdAt: launch + 1,
      updatedAt: launch + 1,
    });
    await fillFn(fake.ctx, { now: NOW });
    await drain(fake);
    const days = fake
      .rows("adminDailyStats")
      .filter((row) => row.ready)
      .map((row) => row.day)
      .sort();
    expect(days).toEqual(["2026-12-28", "2026-12-29"]);
    const launchRow = fake
      .rows("adminDailyStats")
      .find((row) => row.day === "2026-12-28");
    expect(launchRow).toMatchObject({ notes: 1, ready: true });
    await fillFn(fake.ctx, { now: NOW });
    await drain(fake);
    expect(
      fake.rows("adminDailyStats").find((row) => row.day === "2026-12-28"),
    ).toMatchObject({ notes: 1 });
  });

  it("keeps saved counts after a later deletion and strips that person's ids", async () => {
    const fake = createFakeConvexCtx();
    const user = await insertUser(fake, { email: OTHER_EMAIL, google: true });
    await fake.ctx.db.insert(
      "adminDailyStats",
      emptyStats("2026-12-29", {
        notes: 4,
        activeUserIds: [user],
        practiceUserIds: [user],
        visitorUserIds: [user],
      }),
    );
    fake.signIn(user);
    await deleteAccountFn(fake.ctx, {});
    await drain(fake);
    const saved = fake
      .rows("adminDailyStats")
      .find((row) => row.day === "2026-12-29");
    expect(saved).toMatchObject({
      notes: 4,
      activeUserIds: [],
      practiceUserIds: [],
      visitorUserIds: [],
    });
  });

  it("does not seed preview history on production", async () => {
    vi.stubEnv(PREVIEW_ADMIN_STATS_FLAG, "1");
    vi.stubEnv(SAMPLE_DATA_FLAG, "1");
    vi.stubEnv("CONVEX_CLOUD_URL", PRODUCTION_CONVEX_CLOUD_URL);
    const fake = createFakeConvexCtx();
    const result = await seedFn(fake.ctx, { now: NOW });
    expect(result).toEqual({ seeded: false, days: 0 });
    expect(fake.rows("adminDailyStats")).toEqual([]);
  });
});

describe("nightly cron", () => {
  it("runs at 08:15 UTC (after Pacific midnight)", () => {
    const job = Object.values(crons.crons).find(
      (item) => item.name === "adminStats:fillMissingDays",
    );
    expect(job?.schedule).toEqual({ type: "cron", cron: "15 8 * * *" });
  });
});
