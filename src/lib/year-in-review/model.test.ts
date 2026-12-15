import { describe, expect, it } from "vitest";
import { MAX_MEMORY_CARDS } from "./cards";
import { buildSampleInput } from "./fixture";
import { buildYearInReview, isEmptyYear } from "./model";
import type { YirInput } from "./types";

const shown = (input: YirInput) =>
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
});

describe("isEmptyYear", () => {
  const empty = (input: YirInput) => isEmptyYear(buildYearInReview(input));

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
