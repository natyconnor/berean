import { describe, expect, it } from "vitest";
import {
  memorizedVerse,
  ROMANS_8_28,
  yearInReviewInput,
} from "@/test/year-in-review-input";
import {
  homeNotes,
  threeSlideInput,
  twoSlideInput,
  webLinks,
} from "@/test/year-in-review-live-queries";
import { MEMORY_ACT } from "./cards";
import { buildSampleInput } from "./fixture";
import {
  buildYearInReview,
  isEmptyYear,
  repeatedActivitySlideCount,
  yearInReviewTextChapters,
} from "./model";
import type {
  YearInReviewHighlight,
  YearInReviewInput,
  YearInReviewNote,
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
    expect(
      model.cards
        .filter((c) => c.shown && c.act === MEMORY_ACT)
        .map((c) => c.id),
    ).toEqual(["heart", "strength", "clock", "climb", "hard"]);
    // Enough for the ladder too, but five Memory cards come before it.
    expect(model.ladder.started).toBeGreaterThanOrEqual(5);
    expect(model.cards.filter((c) => !c.shown).map((c) => c.id)).toEqual([
      "rhythm",
      "carried",
      "ladder",
    ]);
    expect(model.word?.word).toBe("grace");
    expect(model.verse?.label).toBe("Romans 8:28");
    expect(model.page).toMatchObject({ book: "Psalms", chapter: 23, count: 6 });
  });

  it("skips Memory cards for someone who never used Memory", () => {
    const model = buildYearInReview(buildSampleInput("notes", 2026));
    expect(model.cards.filter((c) => c.shown && c.act === MEMORY_ACT)).toEqual(
      [],
    );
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
  });

  it("quotes the person's own writing for the word of the year", () => {
    const input = buildSampleInput("full", 2026);
    const verse =
      "For by grace you have been saved through faith. And this is not your own doing; it is the gift of God.";
    input.notes = input.notes.map((n) => ({
      ...n,
      text: `> ${verse}\n${n.text}`,
    }));
    const examples = buildYearInReview(input).word?.examples ?? [];
    expect(examples).toHaveLength(2);
    for (const example of examples) {
      expect(example.text).toMatch(/grace/i);
      expect(example.text).not.toContain("saved through faith");
    }
  });

  it("skips Word of the year when no word repeats across notes", () => {
    const input = buildSampleInput("reduced", 2026);
    const hapax = [
      "alpaca",
      "badger",
      "cougar",
      "dingo",
      "ermine",
      "ferret",
      "gibbon",
      "heron",
      "ibex",
      "jackal",
      "koala",
      "lemur",
    ];
    input.notes = input.notes.map((n, i) => ({
      ...n,
      text: hapax[i] ?? `hapax${"abcdefghijklmnopqrstuvwxyz"[i % 26]}`,
    }));
    expect(shown(input)).not.toContain("word");
  });

  it("keeps page and Recite in the deck before Bible text loads", () => {
    const input = { ...buildSampleInput("full", 2026), texts: new Map() };
    const ids = shown(input);
    expect(ids).toContain("page");
    expect(ids).toContain("verse");
    expect(ids).toContain("recite");
    expect(ids).not.toContain("poem");
    const model = buildYearInReview(input);
    expect(model.page?.lines).toBeNull();
    expect(model.recite?.text).toBeNull();
    expect(yearInReviewTextChapters(model).length).toBeLessThanOrEqual(3);
  });

  it("does not change the shown cards or carried count when text arrives", () => {
    const base = buildSampleInput("full", 2026);
    const without = buildYearInReview({ ...base, texts: new Map() });
    const withText = buildYearInReview(base);
    expect(shown({ ...base, texts: new Map() })).toEqual(shown(base));
    expect(without.memory.wordsRecited).toBe(withText.memory.wordsRecited);
    expect(without.word?.word).toBe(withText.word?.word);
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
    expect(shown(input)).not.toContain("strength");
    expect(model.timeToLearn.memorizedDays).toBeNull();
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
    const v = memorizedVerse({
      tries: [
        tryAt("2026-03-01", "learn", 0),
        tryAt("2026-03-10", "learn", 3),
        tryAt("2026-03-12", "review", 3),
      ],
    });
    const model = buildYearInReview(
      yearInReviewInput({
        memory: { verses: [v], passages: [] },
      }),
    );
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
    const homeNote = (id: string): YearInReviewNote => ({
      id,
      createdAt: t,
      updatedAt: t,
      text: "one two three",
      refs: [ROMANS_8_28],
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
    const model = buildYearInReview(
      yearInReviewInput({
        notes: [homeNote("n1"), homeNote("n2"), homeNote("n3")],
        highlights: [highlight],
      }),
    );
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
  const modelOf = (input: YearInReviewInput) => buildYearInReview(input);
  const countOf = (input: YearInReviewInput) =>
    repeatedActivitySlideCount(modelOf(input));
  const empty = (input: YearInReviewInput) => isEmptyYear(modelOf(input));

  it("is a year with no activity at all", () => {
    // Everything happened in 2027; look back at 2026.
    const input = buildSampleInput("full", 2027);
    expect(empty({ ...input, year: 2026, now: Date.UTC(2026, 11, 10) })).toBe(
      true,
    );
  });

  it("hides two qualifying slides and lists three, including page", () => {
    expect(countOf(twoSlideInput(2026))).toBe(2);
    expect(empty(twoSlideInput(2026))).toBe(true);
    expect(countOf(threeSlideInput(2026))).toBe(3);
    expect(empty(threeSlideInput(2026))).toBe(false);
    expect(modelOf(threeSlideInput(2026)).page).not.toBeNull();
  });

  it("counts page the same with and without Bible text", () => {
    const withoutText = threeSlideInput(2026);
    const withText = {
      ...withoutText,
      texts: new Map([["John 3:16", "For God so loved the world"]]),
    };
    expect(countOf(withoutText)).toBe(countOf(withText));
    expect(empty(withoutText)).toBe(false);
    expect(modelOf(withoutText).page?.lines).toBeNull();
  });

  it("does not count excluded slides", () => {
    const input = buildSampleInput("full", 2026);
    const heartsOnly = {
      ...input,
      notes: [],
      links: [],
      highlights: [],
      memory: { verses: [], passages: [] },
    };
    expect(heartsOnly.hearts.length).toBeGreaterThan(0);
    expect(countOf(heartsOnly)).toBe(0);
    expect(empty(heartsOnly)).toBe(true);
    // Two of the 12 plus hearts, shelf, open, letter: still hidden.
    expect(countOf(twoSlideInput(2026))).toBe(2);
    expect(
      empty({
        ...twoSlideInput(2026),
        hearts: heartsOnly.hearts,
      }),
    ).toBe(true);
  });

  it("counts notes, highlights, links and Memory as separate slides", () => {
    const year = 2026;
    const noteWords = Array.from({ length: 1000 }, () => "word").join(" ");
    const notesYear: YearInReviewInput = {
      ...twoSlideInput(year),
      highlights: [],
      links: [],
      notes: [
        ...homeNotes(year),
        {
          ...homeNotes(year)[0],
          id: "feb",
          text: noteWords,
          createdAt: Date.UTC(year, 1, 15, 12),
          updatedAt: Date.UTC(year, 1, 15, 12),
          localDate: `${year}-02-15`,
        },
        {
          ...homeNotes(year)[0],
          id: "mar",
          createdAt: Date.UTC(year, 2, 15, 12),
          updatedAt: Date.UTC(year, 2, 15, 12),
          localDate: `${year}-03-15`,
        },
        {
          ...homeNotes(year)[0],
          id: "apr",
          createdAt: Date.UTC(year, 3, 15, 12),
          updatedAt: Date.UTC(year, 3, 15, 12),
          localDate: `${year}-04-15`,
        },
      ],
    };
    expect(countOf(notesYear)).toBe(3);
    expect(empty(notesYear)).toBe(false);

    const highlightMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((month) => {
      const createdAt = Date.UTC(year, month - 1, 10, 12);
      return {
        id: `color-${month}`,
        book: "John",
        chapter: 3,
        verse: month,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt,
        localDate: `${year}-${String(month).padStart(2, "0")}-10`,
        timeZone: "UTC",
      };
    });
    const highlightsYear = {
      ...twoSlideInput(year),
      highlights: highlightMonths,
      links: [],
    };
    // home + page (10 in one chapter) + color (10 across 3+ months).
    expect(countOf(highlightsYear)).toBe(3);
    expect(empty(highlightsYear)).toBe(false);

    expect(webLinks(year)).toHaveLength(5);
    expect(countOf(threeSlideInput(year))).toBe(3);

    const verses: YearInReviewVerseMemory[] = [1, 2, 3, 4, 5].map((n) => ({
      id: `mem-${n}`,
      ref: {
        book: "John",
        chapter: 1,
        startVerse: n,
        endVerse: n,
      },
      status: "learning" as const,
      learnStage: 1,
      intervalDays: 1,
      tries: [0, 1, 2, 3].map((i) => {
        const day = (n - 1) * 2 + i + 1;
        const date = `${year}-01-${String(day).padStart(2, "0")}`;
        return {
          t: Date.UTC(year, 0, day, 12),
          mode: "learn" as const,
          stage: 1,
          accuracy: 90,
          localDate: date,
          timeZone: "UTC",
        };
      }),
    }));
    const memoryYear: YearInReviewInput = {
      year,
      timeZone: "UTC",
      now: Date.UTC(year, 11, 10),
      notes: [],
      links: [],
      highlights: [],
      hearts: [],
      memory: { verses, passages: [] },
      texts: new Map(),
    };
    const memoryModel = modelOf(memoryYear);
    expect(memoryModel.memory.tries.length).toBe(20);
    expect(memoryModel.memory.practiceDays).toBeGreaterThanOrEqual(10);
    expect(memoryModel.ladder.started).toBe(5);
    expect(countOf(memoryYear)).toBe(3);
    expect(empty(memoryYear)).toBe(false);
  });

  it("counts Memory slides even when the five-card cap hides some", () => {
    const full = modelOf(buildSampleInput("full", 2026));
    expect(
      full.cards.filter((c) => c.shown && c.act === MEMORY_ACT),
    ).toHaveLength(5);
    expect(full.cards.find((c) => c.id === "ladder")?.shown).toBe(false);
    expect(full.ladder.started).toBeGreaterThanOrEqual(5);
    expect(repeatedActivitySlideCount(full)).toBeGreaterThanOrEqual(3);
    expect(empty(buildSampleInput("full", 2026))).toBe(false);
  });

  it("still hides a Memory-only year that does not unlock three slides", () => {
    const input = buildSampleInput("memory", 2026);
    const oneVerse = {
      ...input,
      memory: {
        verses: input.memory.verses.slice(0, 1).map((v) => ({
          ...v,
          tries: v.tries.slice(0, 3),
        })),
        passages: [],
      },
    };
    expect(countOf(oneVerse)).toBeLessThan(3);
    expect(empty(oneVerse)).toBe(true);
  });
});
