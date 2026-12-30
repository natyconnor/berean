import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import { seedPreviewMemory } from "../../convex/seedPreviewMemory";
import { SAMPLE_DATA_FLAG } from "../../convex/lib/seed/devSeedSupport";
import { createFakeConvexCtx, handlerOf } from "@/test/fake-convex-ctx";
import {
  DORMANT_SLICE_1_SEED_TOKEN,
  NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
} from "./preview-seed-set";
import {
  YEAR_IN_REVIEW_2_SEED_TOKEN,
  YEAR_IN_REVIEW_3_SEED_TOKEN,
  YEAR_IN_REVIEW_DROP_NOTE_CONTENT,
} from "./preview-year-in-review-seed";
import { drainYearStatsJobs } from "@/test/year-stats-job";

const USER = "users:u" as Id<"users">;
const NOW = Date.parse("2026-07-12T16:00:00.000Z");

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

beforeEach(() => {
  vi.stubEnv(SAMPLE_DATA_FLAG, "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the sample data setting", () => {
  const seeds: [string, object][] = [
    ["the full sample", { now: NOW }],
    ["a small set", { now: NOW, tokens: ["john-3-16"] }],
    [
      DORMANT_SLICE_1_SEED_TOKEN,
      { now: NOW, tokens: [DORMANT_SLICE_1_SEED_TOKEN] },
    ],
    [
      NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN,
      { now: NOW, tokens: [NOTES_HIGHLIGHTS_ONLY_SEED_TOKEN] },
    ],
    [
      YEAR_IN_REVIEW_3_SEED_TOKEN,
      { now: NOW, tokens: [YEAR_IN_REVIEW_3_SEED_TOKEN] },
    ],
  ];

  it.each(seeds)("refuses %s when it is unset", async (_name, args) => {
    vi.stubEnv(SAMPLE_DATA_FLAG, undefined);
    const fake = withAuth(createFakeConvexCtx());
    await fake.ctx.db.insert("userMemoryStats", {
      userId: USER,
      new: 1,
      learning: 0,
      reviewing: 0,
      mastered: 0,
      total: 1,
      updatedAt: NOW,
    });
    // An anonymous account is no exception.
    await fake.ctx.db.insert("authAccounts", {
      userId: USER,
      provider: "anonymous",
      providerAccountId: "anon",
    });

    await expect(seedHandler(fake.ctx, args)).rejects.toThrow(
      /sample data is off on this deployment/i,
    );
    expect(fake.rows("userMemoryStats")).toHaveLength(1);
    expect(fake.rows("verseMemory")).toEqual([]);
  });

  it.each(["", "0", "false"])("refuses when it is %o", async (flag) => {
    vi.stubEnv(SAMPLE_DATA_FLAG, flag);
    const fake = withAuth(createFakeConvexCtx());
    await expect(seedHandler(fake.ctx, { now: NOW })).rejects.toThrow(
      /sample data is off/i,
    );
  });

  it.each(["1", "true"])(
    "loads the full sample when it is %o",
    async (flag) => {
      vi.stubEnv(SAMPLE_DATA_FLAG, flag);
      const fake = withAuth(createFakeConvexCtx());
      await seedHandler(fake.ctx, { now: NOW, tzOffsetMinutes: 240 });
      expect(fake.rows("verseMemory").length).toBeGreaterThan(0);
    },
  );
});

describe("dormant-slice-1 preview seed", () => {
  it("leaves unstamped tries with no practice days or backfill", async () => {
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

describe("year-in-review preview seeds", () => {
  /** One never-tried verse, so a later /memory visit is not first-run. */
  function expectMemoryKeptFromAutoSeed(
    fake: ReturnType<typeof createFakeConvexCtx>,
  ) {
    expect(fake.rows("verseMemory")).toMatchObject([
      { inMemory: true, status: "new" },
    ]);
    expect(fake.rows("verseMemoryReviews")).toEqual([]);
    expect(fake.rows("savedVerses")).toEqual([]);
    expect(fake.rows("packs")).toEqual([]);
  }

  it("loads three qualifying slides including page, listed for the listable year", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-29T18:00:00.000Z"));
    const fake = withAuth(createFakeConvexCtx());
    const summary = await seedHandler(fake.ctx, {
      now: Date.now(),
      tokens: [YEAR_IN_REVIEW_3_SEED_TOKEN],
    });
    expect(summary).toMatchObject({ verseCount: 1, packCount: 0 });
    expect(fake.rows("notes")).toHaveLength(6);
    expect(fake.rows("highlights")).toHaveLength(3);
    expect(
      fake
        .rows("notes")
        .some((row) => row.content === YEAR_IN_REVIEW_DROP_NOTE_CONTENT),
    ).toBe(true);
    expectMemoryKeptFromAutoSeed(fake);
    expectOnlyYearStatsScheduled(fake);
    await drainYearStatsJobs(fake);
    const row = fake.rows("userYearStats").find((r) => r.year === 2026);
    expect(row?.hasActivity).toBe(true);
    expect(row?.memorizedVerses).toBe(0);
    vi.useRealTimers();
  });

  it("loads two qualifying slides that stay unlisted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-29T18:00:00.000Z"));
    const fake = withAuth(createFakeConvexCtx());
    await seedHandler(fake.ctx, {
      now: Date.now(),
      tokens: [YEAR_IN_REVIEW_2_SEED_TOKEN],
    });
    expect(fake.rows("notes")).toHaveLength(3);
    expect(fake.rows("highlights")).toHaveLength(3);
    expectMemoryKeptFromAutoSeed(fake);
    await drainYearStatsJobs(fake);
    const row = fake.rows("userYearStats").find((r) => r.year === 2026);
    expect(row?.hasActivity).toBe(false);
    vi.useRealTimers();
  });

  it("keeps Memory occupied so a later visit does not load the full sample", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-29T18:00:00.000Z"));
    const fake = withAuth(createFakeConvexCtx());
    await seedHandler(fake.ctx, {
      now: Date.now(),
      tokens: [YEAR_IN_REVIEW_2_SEED_TOKEN],
    });
    expectMemoryKeptFromAutoSeed(fake);
    await drainYearStatsJobs(fake);
    expect(
      fake.rows("userYearStats").find((r) => r.year === 2026)?.hasActivity,
    ).toBe(false);

    await seedHandler(fake.ctx, {
      now: Date.now(),
      tokens: [YEAR_IN_REVIEW_2_SEED_TOKEN],
    });
    expect(fake.rows("notes")).toHaveLength(3);
    expect(fake.rows("highlights")).toHaveLength(3);
    expectMemoryKeptFromAutoSeed(fake);
    vi.useRealTimers();
  });
});

describe("the full preview sample", () => {
  it("still qualifies for Year in Review in December", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-10T18:00:00.000Z"));
    const fake = withAuth(createFakeConvexCtx());
    await seedHandler(fake.ctx, {
      now: Date.now(),
      tzOffsetMinutes: 0,
    });
    fake.scheduled.splice(
      0,
      fake.scheduled.length,
      ...fake.scheduled.filter(([, ref]) =>
        getFunctionName(ref as never).startsWith("yearStats:"),
      ),
    );
    await drainYearStatsJobs(fake);
    const row = fake.rows("userYearStats").find((r) => r.year === 2026);
    expect(row?.hasActivity).toBe(true);
    vi.useRealTimers();
  });
});
