import { describe, expect, it } from "vitest";

import { getFunctionName, type FunctionReference } from "convex/server";

import type { Id } from "../../convex/_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../convex/_generated/server";
import {
  NOTE_RECOUNT_PAGE_SIZE,
  applyNoteChange,
  computeOnboardingMilestones,
  countNotes,
  recordNoteChange,
  type NoteMilestoneCounts,
} from "../../convex/lib/onboarding";
import { backfillNoteMilestones } from "../../convex/migrations";
import {
  ensureNoteMilestones,
  getOnboardingStatus,
  recountNoteMilestones,
} from "../../convex/onboarding";
import { update as updateNote } from "../../convex/notes";
import { resolveTutorialStatus } from "../../convex/lib/tutorial";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import {
  EXPAND_NOTES_MIN_TOTAL_NOTES,
  SEARCH_MIN_DISTINCT_TAGS,
  SEARCH_MIN_NOTES_TOTAL,
  SEARCH_MIN_NOTES_WITH_TAGS,
  STARTER_TAGS_MIN_TAGGED_NOTES,
  STUDY_MIN_NOTES,
  VERSE_LINKS_MIN_NOTES,
  shouldRevealExpandAllNotes,
  shouldRevealSearch,
  shouldRevealStarterTags,
  shouldRevealStudy,
  shouldRevealVerseLinks,
} from "./staged-onboarding-thresholds";

const USER_ID = "users:u1" as Id<"users">;

type Handler = (ctx: MutationCtx, args: object) => Promise<unknown>;

function handlerOf(fn: unknown): Handler {
  return (fn as { _handler: Handler })._handler;
}

const HANDLERS: Record<string, Handler> = {
  "onboarding:recountNoteMilestones": handlerOf(recountNoteMilestones),
  "migrations:backfillNoteMilestones": handlerOf(backfillNoteMilestones),
};

/**
 * The shared fake with `tables` seeded for the user (rows only need the fields
 * a test reads), plus a queue that `step` and `drain` run scheduled jobs from.
 */
async function fakeCtx(tables: Record<string, object[]> = {}) {
  const fake = createFakeConvexCtx();
  fake.signIn(USER_ID);
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      await fake.ctx.db.insert(
        table as "notes",
        { userId: USER_ID, ...row } as never,
      );
    }
  }

  const jobs = () =>
    fake.scheduled.map(([, ref, args]) => ({
      name: getFunctionName(ref as FunctionReference<"mutation", "internal">),
      args: args as object,
    }));
  /** Run the next scheduled job (FIFO). */
  const step = async () => {
    const [job] = jobs();
    fake.scheduled.shift();
    await HANDLERS[job.name](fake.ctx, job.args);
  };

  return {
    ...fake,
    jobs,
    step,
    rollup: () => fake.rows("userOnboardingMilestones")[0],
    drain: async () => {
      while (fake.scheduled.length > 0) await step();
    },
  };
}

type Fake = Awaited<ReturnType<typeof fakeCtx>>;

function rollupRow(counts: NoteMilestoneCounts) {
  return { ...counts, updatedAt: 0, builtAt: 1 };
}

async function milestonesFor(counts: NoteMilestoneCounts) {
  const { ctx } = await fakeCtx({
    userOnboardingMilestones: [rollupRow(counts)],
  });
  const milestones = await computeOnboardingMilestones(ctx, USER_ID);
  if (!milestones) throw new Error("expected milestones");
  return milestones;
}

function notes(count: number, tags: string[] = []) {
  return Array.from({ length: count }, () => ({ tags }));
}

/** What the row should hold: a full count of the notes that exist now. */
function expectRowMatchesNotes(fake: Fake) {
  const row = fake.rollup();
  expect(row?.builtAt).toBeDefined();
  expect(row?.scannedThrough).toBeUndefined();
  const expected = countNotes(
    fake.rows("notes") as unknown as { tags: string[] }[],
  );
  expect({
    notesCount: row?.notesCount,
    taggedNotesCount: row?.taggedNotesCount,
    tagCounts: [...(row?.tagCounts as { tag: string }[])].sort((a, b) =>
      a.tag.localeCompare(b.tag),
    ),
  }).toEqual({
    ...expected,
    tagCounts: [...expected.tagCounts].sort((a, b) =>
      a.tag.localeCompare(b.tag),
    ),
  });
  expect(fake.rows("userOnboardingMilestones")).toHaveLength(1);
}

/** Simulate a note writer: change the note, then record it (as notes.ts does). */
async function retag(fake: Fake, index: number, tags: string[]) {
  const note = fake.rows("notes")[index];
  const before = { ...note };
  await fake.ctx.db.patch(note._id as never, { tags });
  await recordNoteChange(
    fake.ctx,
    USER_ID,
    before as never,
    before.tags as string[],
    tags,
  );
}

async function removeNote(fake: Fake, index: number) {
  const note = { ...fake.rows("notes")[index] };
  await fake.ctx.db.delete(note._id as never);
  await recordNoteChange(
    fake.ctx,
    USER_ID,
    note as never,
    note.tags as string[],
    null,
  );
}

async function addNote(fake: Fake, tags: string[]) {
  const id = await fake.ctx.db.insert("notes", {
    userId: USER_ID,
    content: "note",
    tags,
    createdAt: 1,
    updatedAt: 1,
  });
  const note = await fake.ctx.db.get(id);
  await recordNoteChange(fake.ctx, USER_ID, note!, null, tags);
}

/** A library bigger than one recount page, with a few tags spread through. */
function bigLibrary() {
  return Array.from({ length: NOTE_RECOUNT_PAGE_SIZE * 2 + 37 }, (_, i) => ({
    tags: i % 7 === 0 ? ["grace"] : i % 11 === 0 ? ["faith", "hope"] : [],
  }));
}

const getOnboardingStatusHandler = (
  getOnboardingStatus as unknown as {
    _handler: (ctx: QueryCtx, args: object) => Promise<unknown>;
  }
)._handler;
const ensureHandler = handlerOf(ensureNoteMilestones);
const backfillHandler = HANDLERS["migrations:backfillNoteMilestones"];

describe("note milestone rollup", () => {
  it("counts create, retag, and delete, including distinct tags", () => {
    let counts = countNotes([]);
    counts = applyNoteChange(counts, null, []);
    counts = applyNoteChange(counts, null, ["grace"]);
    counts = applyNoteChange(counts, null, ["grace", "faith"]);
    expect(counts.notesCount).toBe(3);
    expect(counts.taggedNotesCount).toBe(2);
    expect(counts.tagCounts).toHaveLength(2);

    // Removing "faith" from its only note drops the distinct count.
    counts = applyNoteChange(counts, ["grace", "faith"], ["grace"]);
    expect(counts.tagCounts).toEqual([{ tag: "grace", count: 2 }]);

    // "grace" stays while another note still uses it.
    counts = applyNoteChange(counts, ["grace"], null);
    expect(counts).toEqual({
      notesCount: 2,
      taggedNotesCount: 1,
      tagCounts: [{ tag: "grace", count: 1 }],
    });

    // Untagging the last tagged note.
    counts = applyNoteChange(counts, ["grace"], []);
    expect(counts).toEqual({
      notesCount: 2,
      taggedNotesCount: 0,
      tagCounts: [],
    });
  });

  it("matches a full recount after the same writes", () => {
    const incremental = [
      [null, ["a"]],
      [null, ["a", "b"]],
      [null, []],
      [["a", "b"], ["b"]],
      [[], null],
    ].reduce<NoteMilestoneCounts>(
      (counts, [before, after]) => applyNoteChange(counts, before, after),
      countNotes([]),
    );
    expect(incremental).toEqual(countNotes([{ tags: ["a"] }, { tags: ["b"] }]));
  });

  it("stores true totals past the old 30-note scan cap (F2)", () => {
    const counts = countNotes([
      ...notes(40),
      { tags: ["late"] },
      { tags: ["later"] },
    ]);
    expect(counts.notesCount).toBe(42);
    expect(counts.taggedNotesCount).toBe(2);
    expect(counts.tagCounts).toHaveLength(2);
  });
});

describe("tutorial thresholds from the rollup", () => {
  it("gates note-count stages at 2 / 4 / 8 / 12 notes", async () => {
    const at = (n: number) => milestonesFor(countNotes(notes(n)));

    expect(shouldRevealVerseLinks(await at(VERSE_LINKS_MIN_NOTES - 1))).toBe(
      false,
    );
    expect(shouldRevealVerseLinks(await at(VERSE_LINKS_MIN_NOTES))).toBe(true);
    expect(shouldRevealStudy(await at(STUDY_MIN_NOTES - 1))).toBe(false);
    expect(shouldRevealStudy(await at(STUDY_MIN_NOTES))).toBe(true);
    expect(shouldRevealSearch(await at(SEARCH_MIN_NOTES_TOTAL - 1))).toBe(
      false,
    );
    expect(shouldRevealSearch(await at(SEARCH_MIN_NOTES_TOTAL))).toBe(true);
    expect(
      shouldRevealExpandAllNotes(await at(EXPAND_NOTES_MIN_TOTAL_NOTES - 1)),
    ).toBe(false);
    expect(
      shouldRevealExpandAllNotes(await at(EXPAND_NOTES_MIN_TOTAL_NOTES)),
    ).toBe(true);
  });

  it("gates starter tags on tagged notes and Search on distinct tags", async () => {
    expect(shouldRevealStarterTags(await milestonesFor(countNotes([])))).toBe(
      false,
    );
    expect(
      shouldRevealStarterTags(
        await milestonesFor(
          countNotes(notes(STARTER_TAGS_MIN_TAGGED_NOTES, ["grace"])),
        ),
      ),
    ).toBe(true);

    const withTags = (tags: string[]) =>
      milestonesFor(
        countNotes([
          ...notes(SEARCH_MIN_NOTES_WITH_TAGS - tags.length),
          ...tags.map((tag) => ({ tags: [tag] })),
        ]),
      );
    expect(SEARCH_MIN_DISTINCT_TAGS).toBe(2);
    expect(shouldRevealSearch(await withTags(["a"]))).toBe(false);
    expect(shouldRevealSearch(await withTags(["a", "b"]))).toBe(true);
  });
});

describe("getOnboardingStatus", () => {
  it("returns the signed-out defaults without reading anything (F4)", async () => {
    const { ctx, reads } = createFakeConvexCtx();
    expect(await getOnboardingStatusHandler(ctx, {})).toEqual({
      ...resolveTutorialStatus(null),
      milestones: {
        notesCount: 0,
        taggedNotesCount: 0,
        distinctTagCount: 0,
        heartsCount: 0,
        hasInlineVerseLink: false,
        hasExplicitVerseLink: false,
        starterTagCount: 0,
        customTagCount: 0,
      },
      hints: [],
    });
    expect(reads).toEqual([]);
  });

  it("reads the rollup row and bounded flags, never note documents (F1, F5)", async () => {
    const { ctx, reads } = await fakeCtx({
      userOnboardingMilestones: [
        rollupRow(countNotes([...notes(30), { tags: ["grace"] }])),
      ],
      noteInlineVerseLinks: [{}],
      savedVerses: [{}, {}, {}],
      userTags: [{ source: "starter" }, { source: "custom" }],
      userFeatureHints: [{ hintId: "search", shownAt: 5 }],
    });

    const status = await getOnboardingStatusHandler(ctx, {});

    expect(status).toMatchObject({
      milestones: {
        notesCount: 31,
        taggedNotesCount: 1,
        distinctTagCount: 1,
        heartsCount: 2,
        hasInlineVerseLink: true,
        hasExplicitVerseLink: false,
        starterTagCount: 1,
        customTagCount: 1,
      },
      hints: [{ hintId: "search", shownAt: 5 }],
    });
    expect(reads).not.toContain("notes");
    expect(reads.some((read) => read.startsWith("get:"))).toBe(false);
  });

  it("returns null until the rollup exists, without scanning notes", async () => {
    const { ctx, reads } = await fakeCtx({ notes: notes(20) });
    expect(await getOnboardingStatusHandler(ctx, {})).toBeNull();
    expect(reads).toEqual(["userOnboardingMilestones"]);
  });

  it("returns null while a recount is still in progress", async () => {
    const fake = await fakeCtx({ notes: bigLibrary() });
    await ensureHandler(fake.ctx, {});
    expect(fake.rollup()?.builtAt).toBeUndefined();
    expect(await getOnboardingStatusHandler(fake.ctx, {})).toBeNull();

    await fake.drain();
    expect(await getOnboardingStatusHandler(fake.ctx, {})).toMatchObject({
      milestones: { notesCount: NOTE_RECOUNT_PAGE_SIZE * 2 + 37 },
    });
  });
});

describe("paged note recount", () => {
  it("counts a library larger than one page across scheduled pages", async () => {
    const fake = await fakeCtx({ notes: bigLibrary() });

    await ensureHandler(fake.ctx, {});
    expect(fake.rollup()).toMatchObject({ notesCount: NOTE_RECOUNT_PAGE_SIZE });
    expect(fake.jobs()).toEqual([
      { name: "onboarding:recountNoteMilestones", args: { userId: USER_ID } },
    ]);

    await fake.drain();
    expectRowMatchesNotes(fake);
  });

  it("builds a zero row for a user with no notes in one call", async () => {
    const fake = await fakeCtx();
    await ensureHandler(fake.ctx, {});
    expect(fake.scheduled).toEqual([]);
    expect(fake.rollup()).toMatchObject({ notesCount: 0, tagCounts: [] });
    expectRowMatchesNotes(fake);
  });

  it("applies writes made during a recount exactly once", async () => {
    const fake = await fakeCtx({ notes: bigLibrary() });
    await ensureHandler(fake.ctx, {});
    const scannedThrough = fake.rollup()?.scannedThrough as number;
    const notesNow = fake.rows("notes");
    const behind = notesNow.findIndex(
      (note) => note._creationTime <= scannedThrough,
    );
    const ahead = notesNow.findIndex(
      (note) => note._creationTime > scannedThrough,
    );

    // Already counted: the write applies as a delta.
    await retag(fake, behind, ["joy"]);
    // Not counted yet: the scan will read its new tags instead.
    await retag(fake, ahead, ["peace"]);
    // A note created after the recount started is counted once, by the scan.
    await addNote(fake, ["new"]);
    // Deletes on both sides of the mark.
    await removeNote(fake, behind + 1);
    await removeNote(fake, ahead + 1);

    await fake.drain();
    expectRowMatchesNotes(fake);
    expect(fake.rollup()?.tagCounts).toEqual(
      expect.arrayContaining([
        { tag: "joy", count: 1 },
        { tag: "peace", count: 1 },
        { tag: "new", count: 1 },
      ]),
    );
  });

  it("starts a recount when a writer finds no row, counting its note once", async () => {
    const fake = await fakeCtx({ notes: notes(3, ["a"]) });
    await addNote(fake, ["b"]);
    expect(fake.rollup()).toMatchObject({ notesCount: 4 });
    expectRowMatchesNotes(fake);
  });

  it("keeps deltas once the row is complete", async () => {
    const fake = await fakeCtx({ notes: notes(3, ["a"]) });
    await ensureHandler(fake.ctx, {});
    await addNote(fake, ["b"]);
    await retag(fake, 0, []);
    await removeNote(fake, 1);
    expectRowMatchesNotes(fake);
    expect(fake.rollup()).toMatchObject({ notesCount: 3, taggedNotesCount: 2 });
  });

  it("moves the totals when notes.update changes a note's tags", async () => {
    const fake = await fakeCtx({ notes: notes(2, ["a"]) });
    await ensureHandler(fake.ctx, {});
    await handlerOf(updateNote)(fake.ctx, {
      id: fake.rows("notes")[0]._id,
      tags: ["b"],
    });
    expectRowMatchesNotes(fake);
    expect(fake.rollup()?.tagCounts).toEqual([
      { tag: "a", count: 1 },
      { tag: "b", count: 1 },
    ]);
  });
});

describe("backfillNoteMilestones", () => {
  it("walks one user's pages before moving on, then stops", async () => {
    const fake = await fakeCtx({ notes: bigLibrary() });
    const first = await backfillHandler(fake.ctx, {});
    expect(first).toMatchObject({ isDone: false });
    expect(fake.rollup()?.builtAt).toBeUndefined();

    await fake.drain();
    expectRowMatchesNotes(fake);
  });

  it("skips a user whose row is already complete", async () => {
    const complete = rollupRow(countNotes(notes(2)));
    const fake = await fakeCtx({
      notes: notes(5),
      userOnboardingMilestones: [complete],
    });
    expect(await backfillHandler(fake.ctx, {})).toEqual({
      totals: { usersBuilt: 0, usersSkipped: 1, pages: 0 },
      isDone: true,
    });
    expect(fake.rollup()).toMatchObject({ notesCount: 2 });
  });

  it("stays correct when the app's ensure runs alongside it", async () => {
    const fake = await fakeCtx({ notes: bigLibrary() });
    await backfillHandler(fake.ctx, {});
    await ensureHandler(fake.ctx, {});
    await addNote(fake, ["mid"]);
    await fake.step();
    await ensureHandler(fake.ctx, {});
    await retag(fake, 0, ["early"]);
    await fake.drain();

    expectRowMatchesNotes(fake);
    expect(await backfillHandler(fake.ctx, {})).toMatchObject({
      totals: { usersSkipped: 1 },
      isDone: true,
    });
  });
});
