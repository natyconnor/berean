import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  dismissYearInReviewModal,
  loadYearHighlights,
  loadYearInReviewState,
  loadYearLinks,
  loadYearMemory,
  loadYearNotes,
  markYearInReviewOpened,
} from "../../../convex/lib/yearInReview";
import {
  listYearsWithActivity,
  yearStatsFrom,
} from "../../../convex/lib/yearStats";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { runYearStatsFunction } from "@/test/year-stats-job";
import { buildYearInReview, isEmptyYear } from "./model";
import type { YearInReviewInput } from "./types";
import { zonedYearRange } from "./year-range";

/** The first row {@link fakeWithUser} inserts. */
const USER = "users:1" as Id<"users">;
const NY = "America/New_York";
const LA = "America/Los_Angeles";
const NOTE_AT = Date.parse("2026-06-15T17:00:00.000Z");
const HIGHLIGHT_AT = Date.parse("2025-03-01T17:00:00.000Z");
const HEART_AT = Date.parse("2026-08-01T17:00:00.000Z");
const TRY_AT = Date.parse("2024-11-05T17:00:00.000Z");
const PASSAGE_AT = Date.parse("2023-04-10T17:00:00.000Z");
const LINK_AT = Date.parse("2026-01-02T17:00:00.000Z");

type Fake = ReturnType<typeof createFakeConvexCtx>;

async function ref(fake: Fake, book: string, chapter: number, verse: number) {
  return await fake.ctx.db.insert("verseRefs", {
    userId: USER,
    book,
    chapter,
    startVerse: verse,
    endVerse: verse,
  });
}

/** A signed-up user in New York with nothing saved yet. */
async function fakeWithUser() {
  const fake = createFakeConvexCtx();
  await fake.ctx.db.insert("users", {});
  await fake.ctx.db.insert("userTimeState", {
    userId: USER,
    lastTimeZone: NY,
    updatedAt: 0,
  });
  return fake;
}

/** Run the background job for each year from everything in `fake`. */
async function buildYears(fake: Fake, maxYear: number) {
  for (let year = 2022; year <= maxYear; year++) {
    await runYearStatsFunction(fake, "yearStats:buildYear", {
      userId: USER,
      year,
    });
  }
}

/** The years the job lists, and the ones the recap page would fill. */
async function yearsFromLoaders(fake: Fake, maxYear: number) {
  await buildYears(fake, maxYear);
  const available = await listYearsWithActivity(fake.ctx, USER, maxYear);
  const fromModel: number[] = [];
  for (let year = 2022; year <= maxYear; year++) {
    const bound = {
      year,
      viewerZone: NY,
      range: zonedYearRange(year, NY),
    };
    const notes = await loadYearNotes(fake.ctx, USER, bound);
    const links = await loadYearLinks(fake.ctx, USER, bound);
    const marks = await loadYearHighlights(fake.ctx, USER, bound);
    const memory = await loadYearMemory(fake.ctx, USER, bound);
    const input: YearInReviewInput = {
      year,
      timeZone: NY,
      now: Date.now(),
      notes,
      links,
      highlights: marks.highlights,
      hearts: marks.hearts,
      memory,
      texts: new Map(),
    };
    if (!isEmptyYear(buildYearInReview(input))) fromModel.push(year);
    // The job reads page by page with other indexes; the counts still agree.
    const row = fake.rows("userYearStats").find((r) => r.year === year);
    expect(row).toMatchObject(yearStatsFrom(input));
  }
  return { available, fromModel: fromModel.sort((a, b) => b - a) };
}

describe("years listed by the stats job", () => {
  it("matches the recap across notes, links, highlights, hearts and Memory", async () => {
    const fake = await fakeWithUser();
    const john1 = await ref(fake, "John", 1, 1);
    const john3 = await ref(fake, "John", 3, 16);
    const romans = await ref(fake, "Romans", 8, 28);

    await fake.ctx.db.insert("notes", {
      userId: USER,
      content: "a note",
      tags: [],
      createdAt: NOTE_AT,
      updatedAt: NOTE_AT,
      localDate: "2026-06-15",
      timeZone: NY,
    });
    await fake.ctx.db.insert("highlights", {
      userId: USER,
      book: "John",
      chapter: 3,
      verse: 16,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      createdAt: HIGHLIGHT_AT,
      localDate: "2025-03-01",
      timeZone: NY,
    });
    await fake.ctx.db.insert("savedVerses", {
      userId: USER,
      verseRefId: romans,
      book: "Romans",
      chapter: 8,
      createdAt: HEART_AT,
    });
    const linkId = await fake.ctx.db.insert("verseLinks", {
      userId: USER,
      verseRefId1: john1,
      verseRefId2: john3,
    });
    fake.setCreationTime(linkId, LINK_AT);

    const vmId = await fake.ctx.db.insert("verseMemory", {
      userId: USER,
      verseRefId: romans,
      status: "reviewing",
      learnStage: 3,
      ease: 2.3,
      intervalDays: 7,
      dueAt: TRY_AT,
      consecutiveCorrect: 4,
      lapses: 0,
      inMemory: true,
      createdAt: TRY_AT,
    });
    await fake.ctx.db.insert("verseMemoryReviews", {
      userId: USER,
      verseRefId: romans,
      verseMemoryId: vmId,
      quality: "exact",
      accuracy: 95,
      stage: 3,
      mode: "review",
      createdAt: TRY_AT,
      localDate: "2024-11-05",
      timeZone: NY,
    });

    const packId = await fake.ctx.db.insert("packs", {
      userId: USER,
      name: "John 1",
      kind: "scope",
      createdAt: PASSAGE_AT,
      lastOpenedAt: PASSAGE_AT,
    });
    const passageId = await fake.ctx.db.insert("passageMemory", {
      userId: USER,
      packId,
      status: "reviewing",
      pieces: [
        {
          index: 0,
          book: "John",
          chapter: 1,
          startVerse: 1,
          endVerse: 5,
          sectionIndex: 0,
          attachment: "solid",
          learnStage: 3,
          stageReps: 0,
        },
      ],
      addsOnDay: 0,
      ease: 2.3,
      intervalDays: 1,
      dueAt: PASSAGE_AT,
      consecutiveCorrect: 0,
      lapses: 0,
      stageReps: 0,
      createdAt: PASSAGE_AT,
      updatedAt: PASSAGE_AT,
    });
    await fake.ctx.db.insert("passageReviews", {
      userId: USER,
      packId,
      passageMemoryId: passageId,
      kind: "review",
      quality: "exact",
      accuracy: 100,
      createdAt: PASSAGE_AT,
      localDate: "2023-04-10",
      timeZone: NY,
    });

    const { available, fromModel } = await yearsFromLoaders(fake, 2026);
    expect(available).toEqual([]);
    expect(available).toEqual(fromModel);
  });

  it("lists a year with three qualifying slides, including page", async () => {
    const fake = await fakeWithUser();
    const john1 = await ref(fake, "John", 1, 1);
    for (const day of [1, 2, 3]) {
      const createdAt = Date.parse(`2026-06-0${day}T17:00:00.000Z`);
      const noteId = await fake.ctx.db.insert("notes", {
        userId: USER,
        content: "a note",
        tags: [],
        createdAt,
        updatedAt: createdAt,
        localDate: `2026-06-0${day}`,
        timeZone: NY,
      });
      await fake.ctx.db.insert("noteVerseLinks", {
        userId: USER,
        noteId,
        verseRefId: john1,
      });
    }
    for (const verse of [16, 17, 18]) {
      await fake.ctx.db.insert("highlights", {
        userId: USER,
        book: "John",
        chapter: 3,
        verse,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt: Date.parse("2026-06-15T17:00:00.000Z"),
        localDate: "2026-06-15",
        timeZone: NY,
      });
    }
    const john3 = await ref(fake, "John", 3, 16);
    const romans = await ref(fake, "Romans", 8, 28);
    const psalms = await ref(fake, "Psalms", 23, 1);
    const genesis = await ref(fake, "Genesis", 1, 1);
    const matthew = await ref(fake, "Matthew", 5, 3);
    const pairs = [
      [john1, john3],
      [john3, romans],
      [romans, psalms],
      [psalms, genesis],
      [genesis, matthew],
    ] as const;
    for (const [a, b] of pairs) {
      const linkId = await fake.ctx.db.insert("verseLinks", {
        userId: USER,
        verseRefId1: a,
        verseRefId2: b,
      });
      fake.setCreationTime(linkId, Date.parse("2026-06-15T17:00:00.000Z"));
    }

    const { available, fromModel } = await yearsFromLoaders(fake, 2026);
    expect(available).toEqual([2026]);
    expect(available).toEqual(fromModel);
  });

  it("does not count a same-verse @ link or a held Memory try", async () => {
    const fake = await fakeWithUser();
    const john1 = await ref(fake, "John", 1, 1);
    const noteId = await fake.ctx.db.insert("notes", {
      userId: USER,
      content: "self",
      tags: [],
      createdAt: Date.parse("2027-03-01T17:00:00.000Z"),
      updatedAt: Date.parse("2027-03-01T17:00:00.000Z"),
      localDate: "2027-03-01",
      timeZone: NY,
    });
    await fake.ctx.db.insert("noteVerseLinks", {
      userId: USER,
      noteId,
      verseRefId: john1,
    });
    const inlineId = await fake.ctx.db.insert("noteInlineVerseLinks", {
      userId: USER,
      noteId,
      verseRefId: john1,
    });
    fake.setCreationTime(inlineId, Date.parse("2022-05-01T17:00:00.000Z"));

    const vmId = await fake.ctx.db.insert("verseMemory", {
      userId: USER,
      verseRefId: john1,
      status: "learning",
      learnStage: 1,
      ease: 2.3,
      intervalDays: 1,
      dueAt: TRY_AT,
      consecutiveCorrect: 0,
      lapses: 0,
      inMemory: true,
      createdAt: TRY_AT,
    });
    await fake.ctx.db.insert("verseMemoryReviews", {
      userId: USER,
      verseRefId: john1,
      verseMemoryId: vmId,
      quality: "exact",
      accuracy: 95,
      stage: 1,
      mode: "learn",
      holdSchedule: true,
      createdAt: TRY_AT,
      localDate: "2024-11-05",
      timeZone: NY,
    });

    const { available, fromModel } = await yearsFromLoaders(fake, 2027);
    expect(available).toEqual([]);
    expect(available).toEqual(fromModel);
  });

  it("caps at maxYear and uses the item stamp, not the fallback zone", async () => {
    const fake = await fakeWithUser();
    const john1 = await ref(fake, "John", 1, 1);
    for (const day of [29, 30, 31]) {
      const createdAt = Date.parse(`2027-01-01T07:30:00.000Z`);
      const noteId = await fake.ctx.db.insert("notes", {
        userId: USER,
        content: "nye",
        tags: [],
        createdAt,
        updatedAt: createdAt,
        localDate: `2026-12-${day}`,
        timeZone: LA,
      });
      await fake.ctx.db.insert("noteVerseLinks", {
        userId: USER,
        noteId,
        verseRefId: john1,
      });
    }
    for (const verse of [16, 17, 18]) {
      await fake.ctx.db.insert("highlights", {
        userId: USER,
        book: "John",
        chapter: 3,
        verse,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt: Date.parse("2027-01-01T07:30:00.000Z"),
        localDate: "2026-12-31",
        timeZone: LA,
      });
    }
    const john3 = await ref(fake, "John", 3, 16);
    const romans = await ref(fake, "Romans", 8, 28);
    const psalms = await ref(fake, "Psalms", 23, 1);
    const genesis = await ref(fake, "Genesis", 1, 1);
    const matthew = await ref(fake, "Matthew", 5, 3);
    for (const [a, b] of [
      [john1, john3],
      [john3, romans],
      [romans, psalms],
      [psalms, genesis],
      [genesis, matthew],
    ] as const) {
      const linkId = await fake.ctx.db.insert("verseLinks", {
        userId: USER,
        verseRefId1: a,
        verseRefId2: b,
      });
      fake.setCreationTime(linkId, Date.parse("2026-12-31T08:00:00.000Z"));
    }
    await buildYears(fake, 2027);
    expect(await listYearsWithActivity(fake.ctx, USER, 2027)).toEqual([2026]);
    expect(await listYearsWithActivity(fake.ctx, USER, 2025)).toEqual([]);
  });
});

describe("year in review launch state", () => {
  it("dismisses and opens idempotently, per year", async () => {
    const fake = createFakeConvexCtx();
    const dismissedAt = 1_000;
    const openedAt = 2_000;
    await dismissYearInReviewModal(fake.ctx, USER, 2026, dismissedAt);
    await dismissYearInReviewModal(fake.ctx, USER, 2026, dismissedAt + 50);
    expect(await loadYearInReviewState(fake.ctx, USER, 2026)).toEqual({
      modalDismissed: true,
      opened: false,
    });
    expect(fake.rows("userYearInReview")[0]).toMatchObject({
      year: 2026,
      modalDismissedAt: dismissedAt,
    });

    await markYearInReviewOpened(fake.ctx, USER, 2026, openedAt);
    await markYearInReviewOpened(fake.ctx, USER, 2026, openedAt + 50);
    expect(await loadYearInReviewState(fake.ctx, USER, 2026)).toEqual({
      modalDismissed: true,
      opened: true,
    });
    expect(fake.rows("userYearInReview")[0]).toMatchObject({
      year: 2026,
      modalDismissedAt: dismissedAt,
      openedAt,
    });

    await markYearInReviewOpened(fake.ctx, USER, 2025, 3_000);
    expect(await loadYearInReviewState(fake.ctx, USER, 2026)).toEqual({
      modalDismissed: true,
      opened: true,
    });
    expect(await loadYearInReviewState(fake.ctx, USER, 2025)).toEqual({
      modalDismissed: true,
      opened: true,
    });
  });
});
