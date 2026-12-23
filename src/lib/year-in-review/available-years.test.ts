import { describe, expect, it } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  dismissYearInReviewModal,
  loadAvailableYears,
  loadYearHighlights,
  loadYearInReviewState,
  loadYearLinks,
  loadYearMemory,
  loadYearNotes,
  markYearInReviewOpened,
} from "../../../convex/lib/yearInReview";
import { createFakeConvexCtx } from "@/test/fake-convex-ctx";
import { buildYearInReview, isEmptyYear } from "./model";
import { zonedYearRange } from "./year-range";

const USER = "users:u" as Id<"users">;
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

async function yearsFromLoaders(fake: Fake, maxYear: number) {
  const available = await loadAvailableYears(fake.ctx, USER, {
    viewerZone: NY,
    maxYear,
  });
  const fromModel: number[] = [];
  for (let year = 2023; year <= maxYear; year++) {
    const bound = {
      year,
      viewerZone: NY,
      range: zonedYearRange(year, NY),
    };
    const notes = await loadYearNotes(fake.ctx, USER, bound);
    const links = await loadYearLinks(fake.ctx, USER, bound);
    const marks = await loadYearHighlights(fake.ctx, USER, bound);
    const memory = await loadYearMemory(fake.ctx, USER, bound);
    const empty = isEmptyYear(
      buildYearInReview({
        year,
        timeZone: NY,
        now: Date.UTC(year, 11, 15),
        notes,
        links,
        highlights: marks.highlights,
        hearts: marks.hearts,
        memory,
        texts: new Map(),
      }),
    );
    if (!empty) fromModel.push(year);
  }
  return { available, fromModel: fromModel.sort((a, b) => b - a) };
}

describe("loadAvailableYears", () => {
  it("matches isEmptyYear across notes, links, highlights, hearts and Memory", async () => {
    const fake = createFakeConvexCtx();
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
    fake.get(linkId)!._creationTime = LINK_AT;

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
    expect(available).toEqual([2026, 2025, 2024, 2023]);
    expect(available).toEqual(fromModel);
  });

  it("does not count a same-verse @ link or a held Memory try", async () => {
    const fake = createFakeConvexCtx();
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
    fake.get(inlineId)!._creationTime = Date.parse("2022-05-01T17:00:00.000Z");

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
    expect(available).toEqual([2027]);
    expect(available).toEqual(fromModel);
  });

  it("caps at maxYear and uses the item stamp, not the viewer zone", async () => {
    const fake = createFakeConvexCtx();
    await fake.ctx.db.insert("notes", {
      userId: USER,
      content: "nye",
      tags: [],
      createdAt: Date.parse("2027-01-01T07:30:00.000Z"),
      updatedAt: Date.parse("2027-01-01T07:30:00.000Z"),
      localDate: "2026-12-31",
      timeZone: LA,
    });
    expect(
      await loadAvailableYears(fake.ctx, USER, {
        viewerZone: NY,
        maxYear: 2026,
      }),
    ).toEqual([2026]);
    expect(
      await loadAvailableYears(fake.ctx, USER, {
        viewerZone: NY,
        maxYear: 2025,
      }),
    ).toEqual([]);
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
