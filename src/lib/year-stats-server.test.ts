import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import crons from "../../convex/crons";
import { passageValue } from "../../convex/lib/yearInReviewValues";
import { rebuildYearStats, type YearPage } from "../../convex/lib/yearStats";
import { availableYears, recheckYear } from "../../convex/yearInReview";
import {
  createFakeConvexCtx,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";
import {
  drainYearStatsJobs,
  runYearStatsFunction,
  scheduledJobs,
} from "@/test/year-stats-job";

type Handler = (ctx: unknown, args: object) => Promise<unknown>;
const handlerOf = (fn: unknown) => (fn as { _handler: Handler })._handler;

const at = (iso: string) => Date.parse(iso);

async function addUser(fake: FakeConvexCtx, joined = "2025-03-01T12:00:00Z") {
  const id = await fake.ctx.db.insert("users", {});
  // Distinct, because the fake pages by creation time.
  fake.setCreationTime(id, at(joined) + fake.rows("users").length);
  return id;
}

async function addNote(
  fake: FakeConvexCtx,
  userId: Id<"users">,
  iso: string,
  content = "Grace upon grace",
) {
  return await fake.ctx.db.insert("notes", {
    userId,
    content,
    tags: [],
    createdAt: at(iso),
    updatedAt: at(iso),
  });
}

/** Home (3 notes in one chapter) + page (3 highlights). Compass when asked. */
async function addQualifyingYear(
  fake: FakeConvexCtx,
  userId: Id<"users">,
  year: number,
  { compass = true }: { compass?: boolean } = {},
) {
  const refId = await fake.ctx.db.insert("verseRefs", {
    userId,
    book: "John",
    chapter: 1,
    startVerse: 16,
    endVerse: 16,
  });
  if (compass) {
    for (const month of ["03", "04", "05"] as const) {
      const noteId = await addNote(
        fake,
        userId,
        `${year}-${month}-15T12:00:00Z`,
      );
      await fake.ctx.db.insert("noteVerseLinks", {
        userId,
        noteId,
        verseRefId: refId,
      });
    }
  }
  for (const day of ["01", "02", "03"]) {
    const noteId = await addNote(fake, userId, `${year}-06-${day}T12:00:00Z`);
    await fake.ctx.db.insert("noteVerseLinks", {
      userId,
      noteId,
      verseRefId: refId,
    });
  }
  const highlightIds: Id<"highlights">[] = [];
  for (const verse of [16, 17, 18]) {
    highlightIds.push(
      await fake.ctx.db.insert("highlights", {
        userId,
        book: "John",
        chapter: 1,
        verse,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt: at(`${year}-06-15T12:00:00Z`),
        localDate: `${year}-06-15`,
        timeZone: "UTC",
      }),
    );
  }
  return { highlightIds, refId };
}

/** Call a public function signed in as `userId`. */
function callAs(
  fake: FakeConvexCtx,
  userId: Id<"users">,
  fn: unknown,
  args: object,
) {
  const auth = {
    getUserIdentity: () => Promise.resolve({ subject: `${userId}|session` }),
  };
  return handlerOf(fn)({ ...fake.ctx, auth }, args);
}

const listYears = (fake: FakeConvexCtx, userId: Id<"users">, maxYear = 2026) =>
  callAs(fake, userId, availableYears, { maxYear });

const statsRow = (fake: FakeConvexCtx, year: number) =>
  fake.rows("userYearStats").find((row) => row.year === year);

let fake: FakeConvexCtx;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(at("2026-12-10T07:30:00Z"));
  fake = createFakeConvexCtx();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("nightly schedule", () => {
  /** Whether a `minute hour day month *` spec fires at this UTC minute. */
  const fires = (spec: string, when: Date) => {
    const now = [
      when.getUTCMinutes(),
      when.getUTCHours(),
      when.getUTCDate(),
      when.getUTCMonth() + 1,
    ];
    const fields = spec.split(" ");
    return now.every((n, i) => fields[i] === "*" || Number(fields[i]) === n);
  };

  it("runs at 11:30pm Pacific, last on December 31", () => {
    const jobs = Object.values(crons.crons).filter((job) =>
      job.name.startsWith("yearStats:"),
    );
    expect(jobs.map((job) => job.name)).toEqual([
      "yearStats:refreshAll",
      "yearStats:refreshAll",
    ]);
    const specs = jobs.map((job) =>
      job.schedule.type === "cron" ? job.schedule.cron : "",
    );
    const pacific = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      dateStyle: "short",
      timeStyle: "short",
      hourCycle: "h23",
    });
    const runs: string[] = [];
    const end = at("2027-11-30T00:00:00Z");
    for (let t = at("2026-11-30T00:00:00Z"); t < end; t += 30 * 60_000) {
      const when = new Date(t);
      for (const spec of specs) {
        if (fires(spec, when)) runs.push(pacific.format(when));
      }
    }
    expect(runs).toHaveLength(32);
    expect(runs[0]).toBe("2026-11-30, 23:30");
    expect(runs.at(-1)).toBe("2026-12-31, 23:30");
  });

  it.each([
    ["the first run", "2026-12-01T07:30:00Z"],
    ["the December 31 run", "2027-01-01T07:30:00Z"],
    ["a December 31 run that starts late", "2027-01-01T20:00:00Z"],
  ])("builds 2026 on %s", async (_name, when) => {
    vi.setSystemTime(at(when));
    const userId = await addUser(fake);
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    expect(scheduledJobs(fake)).toEqual([
      { name: "yearStats:buildYear", args: { userId, year: 2026 } },
    ]);
  });

  it("reaches every user, a batch at a time, for the same year", async () => {
    for (let i = 0; i < 101; i++) await addUser(fake);
    vi.setSystemTime(at("2027-01-01T07:30:00Z"));
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    // Later batches keep the year even if they run much later.
    vi.setSystemTime(at("2027-01-03T00:00:00Z"));
    await drainYearStatsJobs(fake);
    const rows = fake.rows("userYearStats");
    expect(new Set(rows.map((row) => row.userId)).size).toBe(101);
    expect(rows.every((row) => row.year === 2026)).toBe(true);
  });

  it("lists a year that reaches 3 qualifying slides", async () => {
    const userId = await addUser(fake);
    const { refId } = await addQualifyingYear(fake, userId, 2026, {
      compass: false,
    });
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([]);

    for (const month of ["03", "04", "05"] as const) {
      const noteId = await addNote(fake, userId, `2026-${month}-15T12:00:00Z`);
      await fake.ctx.db.insert("noteVerseLinks", {
        userId,
        noteId,
        verseRefId: refId,
      });
    }
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([2026]);
  });

  it("hides a year that drops below 3 qualifying slides", async () => {
    const userId = await addUser(fake);
    const { highlightIds } = await addQualifyingYear(fake, userId, 2026);
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([2026]);

    await fake.ctx.db.delete(highlightIds[0]);
    await runYearStatsFunction(fake, "yearStats:refreshAll", {});
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([]);
    expect(statsRow(fake, 2026)?.hasActivity).toBe(false);
  });
});

describe("building a year", () => {
  it("saves counts and references, and no text", async () => {
    const userId = await addUser(fake);
    const refId = await fake.ctx.db.insert("verseRefs", {
      userId,
      book: "John",
      chapter: 1,
      startVerse: 16,
      endVerse: 16,
    });
    for (const day of ["01", "02", "03"]) {
      const noteId = await addNote(fake, userId, `2026-05-${day}T12:00:00Z`);
      await fake.ctx.db.insert("noteVerseLinks", {
        userId,
        noteId,
        verseRefId: refId,
      });
    }
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId,
      year: 2026,
    });
    expect(fake.rows("userYearStats")).toEqual([
      {
        _id: expect.any(String) as string,
        _creationTime: expect.any(Number) as number,
        userId,
        year: 2026,
        builtAt: Date.now(),
        hasActivity: false,
        notes: 3,
        noteWords: 9,
        highlights: 0,
        links: 0,
        hearts: 0,
        booksTouched: 1,
        memorizedVerses: 0,
        memorizedPassages: 0,
        practiceTries: 0,
        practiceDays: 0,
        topBooks: ["John"],
        topChapter: { book: "John", chapter: 1 },
        topVerse: { book: "John", chapter: 1, verse: 16 },
      },
    ]);
  });

  it("reads a long history in pages, and only that year's", async () => {
    const userId = await addUser(fake);
    for (let i = 0; i < 250; i++) {
      await addNote(fake, userId, "2026-05-01T12:00:00Z");
    }
    await addNote(fake, userId, "2025-05-01T12:00:00Z");
    await fake.ctx.scheduler.runAfter(
      0,
      (await import("../../convex/_generated/api")).internal.yearStats
        .buildYear,
      { userId, year: 2026 },
    );
    const calls = await drainYearStatsJobs(fake);
    const notePages = calls.filter((call) => call.args.section === "notes");
    expect(notePages).toHaveLength(3);
    expect(statsRow(fake, 2026)).toMatchObject({ notes: 250 });
  });

  it("counts a memorized passage in one year, like the recap", async () => {
    const userId = await addUser(fake);
    const packId = await fake.ctx.db.insert("packs", {
      userId,
      name: "Psalm 23",
      kind: "custom",
      createdAt: 0,
      lastOpenedAt: 0,
    });
    const passageMemoryId = await fake.ctx.db.insert("passageMemory", {
      userId,
      packId,
      status: "reviewing",
      pieces: [],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 7,
      dueAt: 0,
      consecutiveCorrect: 1,
      lapses: 0,
      stageReps: 0,
      createdAt: 0,
      updatedAt: 0,
    });
    for (const iso of ["2025-06-01T12:00:00Z", "2026-06-01T12:00:00Z"]) {
      await fake.ctx.db.insert("passageReviews", {
        userId,
        packId,
        passageMemoryId,
        kind: "review",
        quality: "exact",
        accuracy: 95,
        createdAt: at(iso),
      });
    }
    await rebuildYearStats(fake.ctx, userId, Date.now());
    await drainYearStatsJobs(fake);
    expect(statsRow(fake, 2025)).toMatchObject({ memorizedPassages: 1 });
    expect(statsRow(fake, 2026)).toMatchObject({
      memorizedPassages: 0,
      practiceTries: 1,
    });

    // Convex rejects a page with a field its validator doesn't list.
    const page = (await runYearStatsFunction(fake, "yearStats:readPage", {
      userId,
      year: 2025,
      section: "passageMemory",
      cursor: null,
    })) as YearPage;
    expect(Object.keys(passageValue.fields)).toEqual(
      expect.arrayContaining(Object.keys(page.passages[0])),
    );
  });

  it("replaces the row on the next run", async () => {
    const userId = await addUser(fake);
    const noteId = await addNote(fake, userId, "2026-05-01T12:00:00Z");
    const build = () =>
      runYearStatsFunction(fake, "yearStats:buildYear", { userId, year: 2026 });
    await build();
    await addNote(fake, userId, "2026-06-01T12:00:00Z");
    await fake.ctx.db.delete(noteId);
    await addNote(fake, userId, "2026-07-01T12:00:00Z");
    await build();
    expect(fake.rows("userYearStats")).toHaveLength(1);
    expect(statsRow(fake, 2026)).toMatchObject({ notes: 2 });
  });

  it("saves nothing for an account deleted meanwhile", async () => {
    const userId = await addUser(fake);
    await fake.ctx.db.delete(userId);
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId,
      year: 2026,
    });
    expect(fake.rows("userYearStats")).toEqual([]);
  });

  it("tries again after a failure, then gives up", async () => {
    const userId = await addUser(fake);
    const query = vi.spyOn(fake.ctx.db, "query").mockImplementation(() => {
      throw new Error("temporarily unavailable");
    });
    const args = { userId, year: 2026 };
    await runYearStatsFunction(fake, "yearStats:buildYear", args);
    expect(scheduledJobs(fake)).toEqual([
      { name: "yearStats:buildYear", args: { ...args, attempt: 2 } },
    ]);
    await expect(
      runYearStatsFunction(fake, "yearStats:buildYear", {
        ...args,
        attempt: 3,
      }),
    ).rejects.toThrow("temporarily unavailable");
    query.mockRestore();
    await drainYearStatsJobs(fake);
    expect(statsRow(fake, 2026)).toBeDefined();
  });
});

describe("backfill after a deploy", () => {
  const backfill = async () => {
    await runYearStatsFunction(fake, "migrations:backfillYearStats", {});
    await drainYearStatsJobs(fake);
  };
  const builtYears = () =>
    fake
      .rows("userYearStats")
      .map((row) => row.year)
      .sort();

  it("builds each year since the account began, this one from December", async () => {
    await addUser(fake, "2024-06-01T12:00:00Z");
    vi.setSystemTime(at("2026-11-20T12:00:00Z"));
    await backfill();
    expect(builtYears()).toEqual([2024, 2025]);
    vi.setSystemTime(at("2026-12-01T12:00:00Z"));
    await backfill();
    expect(builtYears()).toEqual([2024, 2025, 2026]);
  });

  it("leaves finished years alone on later deploys", async () => {
    const userId = await addUser(fake);
    await addNote(fake, userId, "2025-05-01T12:00:00Z");
    const noteId = await addNote(fake, userId, "2025-06-01T12:00:00Z");
    await backfill();
    const before = structuredClone(fake.rows("userYearStats"));
    await fake.ctx.db.delete(noteId);
    vi.setSystemTime(at("2027-02-01T12:00:00Z"));
    await backfill();
    expect(fake.rows("userYearStats")).toEqual(before);
  });

  it("starts nothing for an account newer than the last recap", async () => {
    await addUser(fake, "2027-02-01T12:00:00Z");
    vi.setSystemTime(at("2027-03-01T12:00:00Z"));
    await backfill();
    expect(fake.rows("userYearStats")).toEqual([]);
  });

  it("reaches users past the first batch", async () => {
    for (let i = 0; i < 51; i++) await addUser(fake);
    await backfill();
    expect(fake.rows("userYearStats")).toHaveLength(102);
  });
});

describe("recheck listed years after a deploy", () => {
  const recheck = async (args: object = {}) => {
    await runYearStatsFunction(
      fake,
      "migrations:recheckListedYearsForReviewMinimum",
      args,
    );
    await drainYearStatsJobs(fake);
  };

  it("hides a listed year below the minimum and keeps its counts", async () => {
    const userId = await addUser(fake);
    await addNote(fake, userId, "2026-05-01T12:00:00Z");
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId,
      year: 2026,
    });
    expect(statsRow(fake, 2026)).toMatchObject({
      hasActivity: false,
      notes: 1,
    });

    await fake.ctx.db.insert("userYearStats", {
      userId,
      year: 2025,
      builtAt: Date.now(),
      hasActivity: true,
      notes: 4,
      noteWords: 12,
      highlights: 0,
      links: 0,
      hearts: 0,
      booksTouched: 1,
      memorizedVerses: 0,
      memorizedPassages: 0,
      practiceTries: 0,
      practiceDays: 0,
      topBooks: ["John"],
    });
    await recheck();
    expect(statsRow(fake, 2025)).toMatchObject({
      hasActivity: false,
      notes: 4,
    });
    expect(fake.rows("jobCompletions")).toEqual([
      expect.objectContaining({ name: "recheckListedYearsForReviewMinimum" }),
    ]);
  });

  it("does not redo the work on a later deploy", async () => {
    const userId = await addUser(fake);
    const { highlightIds } = await addQualifyingYear(fake, userId, 2026);
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId,
      year: 2026,
    });
    await recheck();
    expect(statsRow(fake, 2026)?.hasActivity).toBe(true);
    const before = structuredClone(fake.rows("userYearStats"));
    await fake.ctx.db.delete(highlightIds[0]);
    await recheck();
    expect(fake.rows("userYearStats")).toEqual(before);
  });

  it("reruns when force is set", async () => {
    const userId = await addUser(fake);
    const { highlightIds } = await addQualifyingYear(fake, userId, 2026);
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId,
      year: 2026,
    });
    await recheck();
    await fake.ctx.db.delete(highlightIds[0]);
    await recheck({ force: true });
    expect(statsRow(fake, 2026)?.hasActivity).toBe(false);
    expect(fake.rows("jobCompletions")).toHaveLength(1);
  });
});

describe("yearInReview.availableYears", () => {
  it("stays empty until the job has run, without reading history", async () => {
    const userId = await addUser(fake);
    await addQualifyingYear(fake, userId, 2026);
    const query = vi.spyOn(fake.ctx.db, "query");
    expect(await listYears(fake, userId)).toEqual([]);
    expect(query.mock.calls).toEqual([["userYearStats"]]);
    query.mockClear();

    await rebuildYearStats(fake.ctx, userId, Date.now());
    await drainYearStatsJobs(fake);
    query.mockClear();
    expect(await listYears(fake, userId)).toEqual([2026]);
    expect(query.mock.calls).toEqual([["userYearStats"]]);
  });

  it("lists only the caller's years, newest first, up to maxYear", async () => {
    const userId = await addUser(fake);
    const other = await addUser(fake);
    await addQualifyingYear(fake, userId, 2025);
    await addQualifyingYear(fake, userId, 2026);
    for (const id of [userId, other]) {
      await rebuildYearStats(fake.ctx, id, Date.now());
    }
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([2026, 2025]);
    expect(await listYears(fake, userId, 2025)).toEqual([2025]);
    expect(await listYears(fake, other)).toEqual([]);
  });
});

describe("yearInReview.recheckYear", () => {
  it("unlists a year below the minimum, keeping its counts", async () => {
    const userId = await addUser(fake);
    const { highlightIds } = await addQualifyingYear(fake, userId, 2025);
    await rebuildYearStats(fake.ctx, userId, Date.now());
    await drainYearStatsJobs(fake);
    expect(await listYears(fake, userId)).toEqual([2025]);
    const notesBefore = statsRow(fake, 2025)?.notes;
    const recheck = async () => {
      await callAs(fake, userId, recheckYear, { year: 2025 });
      return await drainYearStatsJobs(fake);
    };

    await fake.ctx.db.delete(highlightIds[0]);
    await recheck();
    expect(await listYears(fake, userId)).toEqual([]);
    expect(statsRow(fake, 2025)).toMatchObject({
      hasActivity: false,
      notes: notesBefore,
    });

    // Already unlisted: opening it again starts no work.
    expect(await recheck()).toEqual([]);
  });
});
