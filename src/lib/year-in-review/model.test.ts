import { describe, expect, it } from "vitest";
import { MAX_MEMORY_CARDS } from "./cards";
import { buildSampleInput } from "./fixture";
import { buildYearInReview, isEmptyYear } from "./model";
import type {
  YearInReviewHighlight,
  YearInReviewInput,
  YearInReviewNote,
  YearInReviewRef,
  YearInReviewTry,
  YearInReviewVerseMemory,
} from "./types";

const shown = (input: YearInReviewInput) =>
  buildYearInReview(input)
    .cards.filter((c) => c.shown)
    .map((c) => c.id);

describe("buildYearInReview", () => {
  it("shows every card for a full year, with at most five Memory cards", () => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    expect(model.memoryPicked).toHaveLength(MAX_MEMORY_CARDS);
    expect(model.memoryPicked).toEqual([
      "heart",
      "strength",
      "clock",
      "climb",
      "hard",
    ]);
    const ladder = model.cards.find((c) => c.id === "ladder");
    expect(ladder?.shown).toBe(false);
    expect(ladder?.reason).toMatch(/higher on the list/);
    expect(model.word?.word).toBe("grace");
    expect(model.verse?.label).toBe("Romans 8:28");
    expect(model.page).toMatchObject({ book: "Psalms", chapter: 23, count: 6 });
  });

  it("skips Memory cards for someone who never used Memory, and says why", () => {
    const model = buildYearInReview(buildSampleInput("notes", 2026));
    const heart = model.cards.find((c) => c.id === "heart");
    expect(heart).toMatchObject({
      shown: false,
      reason: "Didn’t use Memory this year.",
    });
    expect(model.compass.length).toBeGreaterThanOrEqual(4);
    expect(model.usesMemory).toBe(false);
  });

  it("falls back to memorized verses on the shelf for Memory-only users", () => {
    const model = buildYearInReview(buildSampleInput("memory", 2026));
    expect(model.shelf.unit).toBe("verses");
    expect(shown(buildSampleInput("memory", 2026))).not.toContain("words");
  });

  it("works for a light year", () => {
    const input = buildSampleInput("reduced", 2026);
    const model = buildYearInReview(input);
    expect(model.totals.notes).toBe(12);
    expect(model.totals.highlights).toBe(15);
    expect(model.totals.memorized).toBe(10);
    expect(model.cards.find((c) => c.id === "climb")?.numbers).toContainEqual([
      "Layout",
      "steps",
    ]);
  });

  it("skips a card with too little data and gives the count", () => {
    const input = buildSampleInput("reduced", 2026);
    input.highlights = input.highlights.slice(0, 8);
    const poem = buildYearInReview(input).cards.find((c) => c.id === "poem");
    expect(poem).toMatchObject({
      shown: false,
      reason: "8 highlights, needs 10.",
    });
  });

  it("skips Average time to learn a verse when no verse was started and memorized", () => {
    const input = buildSampleInput("memory", 2026);
    input.memory = {
      verses: input.memory.verses.map((v) => ({
        ...v,
        status: "learning" as const,
        tries: v.tries.filter((t) => t.mode !== "review"),
      })),
      passages: [],
    };
    const model = buildYearInReview(input);
    const strength = model.cards.find((c) => c.id === "strength");
    expect(strength?.shown).toBe(false);
    expect(strength?.reason).toMatch(/started and memorized/);
    expect(model.memoryPicked).not.toContain("strength");
    expect(model.timeToLearn.memorizedDays).toBeNull();
  });

  it("keeps the strength card id so ?card=strength still resolves", () => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    expect(model.cards.some((c) => c.id === "strength")).toBe(true);
    expect(model.cards.find((c) => c.id === "strength")?.title).toBe(
      "Average time to learn a verse",
    );
  });

  it("shows only time to Memorized when nothing reached Mastered this year", () => {
    const tryAt = (
      date: string,
      mode: YearInReviewTry["mode"],
      stage: number,
    ): YearInReviewTry => ({
      t: Date.parse(`${date}T12:00:00.000Z`),
      mode,
      stage,
      accuracy: 95,
      localDate: date,
      timeZone: "UTC",
    });
    const v: YearInReviewVerseMemory = {
      id: "only-memo",
      ref: { book: "John", chapter: 1, startVerse: 1, endVerse: 1 },
      status: "reviewing",
      learnStage: 3,
      intervalDays: 7,
      lapses: 0,
      createdAt: Date.UTC(2026, 0, 1),
      tries: [
        tryAt("2026-03-01", "learn", 0),
        tryAt("2026-03-10", "learn", 3),
        tryAt("2026-03-12", "review", 3),
      ],
    };
    const model = buildYearInReview({
      year: 2026,
      timeZone: "UTC",
      now: Date.UTC(2026, 11, 10),
      notes: [],
      links: [],
      highlights: [],
      hearts: [],
      memory: { verses: [v], passages: [] },
      texts: new Map(),
    });
    expect(model.timeToLearn.memorizedDays).toBe(9);
    expect(model.timeToLearn.masteredDays).toBeNull();
    expect(model.cards.find((c) => c.id === "strength")?.shown).toBe(true);
  });

  it("ignores activity outside the year", () => {
    const input = buildSampleInput("reduced", 2027);
    const model = buildYearInReview({
      ...input,
      year: 2026,
      now: Date.UTC(2026, 11, 10),
    });
    expect(model.totals.notes).toBe(0);
    expect(model.totals.memorized).toBe(0);
  });

  it("spaces home-chapter hover labels around the middle dots", () => {
    const t = Date.UTC(2026, 2, 9, 12);
    const romans8: YearInReviewRef = {
      book: "Romans",
      chapter: 8,
      startVerse: 28,
      endVerse: 28,
    };
    const homeNote = (id: string): YearInReviewNote => ({
      id,
      createdAt: t,
      updatedAt: t,
      text: "one two three",
      refs: [romans8],
      localDate: "2026-03-09",
      timeZone: "UTC",
    });
    const highlight: YearInReviewHighlight = {
      id: "h1",
      book: "Romans",
      chapter: 8,
      verse: 28,
      startOffset: 0,
      endOffset: 4,
      color: "yellow",
      createdAt: t,
      localDate: "2026-03-09",
      timeZone: "UTC",
    };
    const model = buildYearInReview({
      year: 2026,
      timeZone: "UTC",
      now: Date.UTC(2026, 11, 10),
      notes: [homeNote("n1"), homeNote("n2"), homeNote("n3")],
      links: [],
      highlights: [highlight],
      hearts: [],
      memory: { verses: [], passages: [] },
      texts: new Map(),
    });
    expect(model.home?.lanes.find((l) => l.name === "Notes")?.events).toEqual([
      { day: 67, label: "Note · Mar 9 · 3 words" },
      { day: 67, label: "Note · Mar 9 · 3 words" },
      { day: 67, label: "Note · Mar 9 · 3 words" },
    ]);
    expect(
      model.home?.lanes.find((l) => l.name === "Highlights")?.events,
    ).toEqual([{ day: 67, label: "Highlight · Mar 9 · verse 28" }]);
  });
});

describe("isEmptyYear", () => {
  const empty = (input: YearInReviewInput) =>
    isEmptyYear(buildYearInReview(input));

  it("is a year with no activity at all", () => {
    // Everything happened in 2027; look back at 2026.
    const input = buildSampleInput("full", 2027);
    expect(empty({ ...input, year: 2026, now: Date.UTC(2026, 11, 10) })).toBe(
      true,
    );
  });

  it("isn't a year with only Memory, only notes or only hearts", () => {
    expect(empty(buildSampleInput("memory", 2026))).toBe(false);
    expect(empty(buildSampleInput("notes", 2026))).toBe(false);
    const input = buildSampleInput("full", 2026);
    expect(input.hearts.length).toBeGreaterThan(0);
    expect(
      empty({
        ...input,
        notes: [],
        links: [],
        highlights: [],
        memory: { verses: [], passages: [] },
      }),
    ).toBe(false);
  });
});
