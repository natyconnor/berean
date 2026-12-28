import { getFunctionName } from "convex/server";
import { afterEach, describe, expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx } from "../../convex/_generated/server";
import { seedPreviewMemory } from "../../convex/seedPreviewMemory";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import {
  DORMANT_SLICE_1_SEED_TOKEN,
  NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
  PREVIEW_SEED_FLAG,
} from "./preview-seed-set";

const USER = "users:u" as Id<"users">;
const NOW = Date.parse("2026-07-12T16:00:00.000Z");

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;
const seedHandler = handlerOf(seedPreviewMemory);

function withAuth(fake: ReturnType<typeof createFakeConvexCtx>) {
  fake.signIn(USER);
  return fake;
}

/** Seeding rebuilds the year stats, but must not start a practice backfill. */
function expectOnlyYearStatsScheduled(
  fake: ReturnType<typeof createFakeConvexCtx>,
) {
  const names = fake.scheduled.map(([, ref]) => getFunctionName(ref as never));
  expect(new Set(names)).toEqual(new Set(["yearStats:buildYear"]));
}

const previousFlag = process.env[PREVIEW_SEED_FLAG];
const previousDeployment = process.env.CONVEX_DEPLOYMENT;

afterEach(() => {
  if (previousFlag === undefined) delete process.env[PREVIEW_SEED_FLAG];
  else process.env[PREVIEW_SEED_FLAG] = previousFlag;
  if (previousDeployment === undefined) delete process.env.CONVEX_DEPLOYMENT;
  else process.env.CONVEX_DEPLOYMENT = previousDeployment;
});

describe.each([DORMANT_SLICE_1_SEED_TOKEN, NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN])(
  "%s preview seed",
  (token) => {
    it("rejects when the preview flag is unset", async () => {
      delete process.env[PREVIEW_SEED_FLAG];
      process.env.CONVEX_DEPLOYMENT = "dev:test";
      const fake = withAuth(createFakeConvexCtx());
      await expect(
        seedHandler(fake.ctx, { now: NOW, tokens: [token] }),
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
        seedHandler(fake.ctx, { now: NOW, tokens: [token] }),
      ).rejects.toThrow(/only on preview deployments/i);
    });
  },
);

describe("dormant-slice-1 preview seed", () => {
  it("leaves unstamped tries with no practice days or backfill", async () => {
    process.env[PREVIEW_SEED_FLAG] = "1";
    process.env.CONVEX_DEPLOYMENT = "dev:test";
    const fake = withAuth(createFakeConvexCtx());

    await seedHandler(fake.ctx, {
      now: NOW,
      tzOffsetMinutes: 240,
      tokens: [DORMANT_SLICE_1_SEED_TOKEN],
    });

    expect(fake.rows("verseMemoryReviews").length).toBeGreaterThan(0);
    expect(
      fake
        .rows("verseMemoryReviews")
        .every((row) => row.localDate === undefined),
    ).toBe(true);
    expect(fake.rows("passageReviews").length).toBeGreaterThan(0);
    expect(
      fake.rows("passageReviews").every((row) => row.localDate === undefined),
    ).toBe(true);
    expect(fake.rows("userPracticeDays")).toEqual([]);
    expect(fake.rows("userTimeState")).toEqual([]);
    expectOnlyYearStatsScheduled(fake);
  });
});

describe("notes-highlights-only preview seed", () => {
  it("leaves unstamped notes and highlights with no practice logs", async () => {
    process.env[PREVIEW_SEED_FLAG] = "1";
    process.env.CONVEX_DEPLOYMENT = "dev:test";
    const fake = withAuth(createFakeConvexCtx());

    await seedHandler(fake.ctx, {
      now: NOW,
      tokens: [NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN],
    });

    const note = fake.rows("notes")[0];
    expect(note).toMatchObject({ content: "Preview unstamped note" });
    expect(note?.localDate).toBeUndefined();
    expect(note?.timeZone).toBeUndefined();
    const highlight = fake.rows("highlights")[0];
    expect(highlight).toMatchObject({
      book: "John",
      chapter: 3,
      verse: 16,
    });
    expect(highlight?.localDate).toBeUndefined();
    expect(highlight?.timeZone).toBeUndefined();
    expect(fake.rows("verseMemoryReviews")).toEqual([]);
    expect(fake.rows("passageReviews")).toEqual([]);
    expect(fake.rows("userPracticeDays")).toEqual([]);
    expect(fake.rows("userTimeState")).toEqual([]);
    expectOnlyYearStatsScheduled(fake);
  });

  it("clears the old notes' links and counts the notes again", async () => {
    process.env[PREVIEW_SEED_FLAG] = "1";
    process.env.CONVEX_DEPLOYMENT = "dev:test";
    const fake = withAuth(createFakeConvexCtx());
    const { db } = fake.ctx;
    const verseRefId = await db.insert("verseRefs", {
      userId: USER,
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
    for (const content of ["One", "Two"]) {
      const noteId = await db.insert("notes", {
        userId: USER,
        content,
        tags: ["faith"],
        createdAt: NOW,
        updatedAt: NOW,
      });
      const link = { userId: USER, noteId, verseRefId };
      await db.insert("noteVerseLinks", link);
      await db.insert("noteInlineVerseLinks", link);
    }
    await db.insert("userOnboardingMilestones", {
      userId: USER,
      notesCount: 2,
      taggedNotesCount: 2,
      tagCounts: [{ tag: "faith", count: 2 }],
      updatedAt: NOW,
      builtAt: NOW,
    });

    await seedHandler(fake.ctx, {
      now: NOW,
      tokens: [NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN],
    });

    expect(fake.rows("noteVerseLinks")).toEqual([]);
    expect(fake.rows("noteInlineVerseLinks")).toEqual([]);
    expect(fake.rows("userOnboardingMilestones")).toMatchObject([
      { notesCount: 1, taggedNotesCount: 0, tagCounts: [] },
    ]);
  });
});
