import { afterEach, describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { seedPreviewMemory } from "../../convex/seedPreviewMemory";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import {
  DORMANT_SLICE_1_SEED_TOKEN,
  PREVIEW_SEED_FLAG,
} from "./preview-seed-set";
import { startOfZonedDay } from "./day-time";
import { DAY_MS } from "./memory-scheduler";

const USER = "users:u" as Id<"users">;
const NOW = Date.parse("2026-07-12T16:00:00.000Z");
const NY = "America/New_York";

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
const seedHandler = handlerOf(seedPreviewMemory);

function withAuth(fake: ReturnType<typeof createFakeConvexCtx>) {
  (fake.ctx as { auth: unknown }).auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${USER}|session` }),
  };
  return fake;
}

const previousFlag = process.env[PREVIEW_SEED_FLAG];
const previousDeployment = process.env.CONVEX_DEPLOYMENT;

afterEach(() => {
  if (previousFlag === undefined) delete process.env[PREVIEW_SEED_FLAG];
  else process.env[PREVIEW_SEED_FLAG] = previousFlag;
  if (previousDeployment === undefined) delete process.env.CONVEX_DEPLOYMENT;
  else process.env.CONVEX_DEPLOYMENT = previousDeployment;
});

describe("dormant-slice-1 preview seed", () => {
  it("rejects when the preview flag is unset", async () => {
    delete process.env[PREVIEW_SEED_FLAG];
    process.env.CONVEX_DEPLOYMENT = "dev:test";
    const fake = withAuth(createFakeConvexCtx());
    await expect(
      seedHandler(fake.ctx, {
        now: NOW,
        tokens: [DORMANT_SLICE_1_SEED_TOKEN],
      }),
    ).rejects.toThrow(/only on preview deployments/i);
  });

  it("rejects on a prod deployment even with the preview flag", async () => {
    process.env[PREVIEW_SEED_FLAG] = "1";
    process.env.CONVEX_DEPLOYMENT = "prod:test";
    const fake = withAuth(createFakeConvexCtx());
    await fake.ctx.db.insert("authAccounts", {
      userId: USER,
      provider: "anonymous",
      providerAccountId: "anon",
    });
    await expect(
      seedHandler(fake.ctx, {
        now: NOW,
        tokens: [DORMANT_SLICE_1_SEED_TOKEN],
      }),
    ).rejects.toThrow(/only on preview deployments/i);
  });

  it("leaves the account dormant on slice 1 after a small seed", async () => {
    process.env[PREVIEW_SEED_FLAG] = "1";
    process.env.CONVEX_DEPLOYMENT = "dev:test";
    const fake = withAuth(createFakeConvexCtx());

    await seedHandler(fake.ctx, {
      now: NOW,
      tzOffsetMinutes: 240,
      tokens: [DORMANT_SLICE_1_SEED_TOKEN, "john-3-16"],
    });

    expect(
      fake
        .rows("verseMemoryReviews")
        .every((row) => row.localDate === undefined),
    ).toBe(true);
    expect(fake.rows("userPracticeDays")).toEqual([]);
    expect(fake.rows("userTimeState")).toEqual([]);
    expect(fake.rows("passageMemory")).toEqual([]);
    expect(fake.rows("passageReviews")).toEqual([]);

    const state = fake.rows("userMemoryReviewDayState");
    expect(state).toEqual([
      expect.objectContaining({
        timeZone: NY,
        backfilled: true,
        version: 2,
      }),
    ]);
    const dayStarts = fake
      .rows("userMemoryReviewDays")
      .map((row) => row.dayStart as number)
      .sort((a, b) => a - b);
    expect(dayStarts).toEqual(
      expect.arrayContaining([
        startOfZonedDay(NOW - 3 * DAY_MS, NY),
        startOfZonedDay(NOW - 2 * DAY_MS, NY),
      ]),
    );
  });
});
