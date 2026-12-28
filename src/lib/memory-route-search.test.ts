import { describe, expect, it } from "vitest";

import { validateMemoryPackSearch } from "./memory-pack-search";
import { validateMemoryTodaySearch } from "./memory-today-search";
import {
  hasMemoryVerseScope,
  parseRefreshSearch,
  validateMemoryVerseSearch,
} from "./memory-verse-search";

describe("validateMemoryVerseSearch", () => {
  it("normalizes a complete scope from string params", () => {
    expect(
      validateMemoryVerseSearch({
        book: " John ",
        chapter: "3",
        startVerse: "16",
        endVerse: "17",
        refresh: "1",
        return: "/memory?panel=pack:abc",
      }),
    ).toEqual({
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 17,
      refresh: true,
      return: "/memory?panel=pack:abc",
    });
  });

  it("defaults a missing endVerse to startVerse", () => {
    expect(
      validateMemoryVerseSearch({
        book: "John",
        chapter: 3,
        startVerse: 16,
      }),
    ).toEqual({
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
  });

  it("clamps an endVerse before startVerse up to startVerse", () => {
    expect(
      validateMemoryVerseSearch({
        book: "John",
        chapter: 3,
        startVerse: 16,
        endVerse: 10,
      }),
    ).toEqual({
      book: "John",
      chapter: 3,
      startVerse: 16,
      endVerse: 16,
    });
  });

  it("drops an incomplete scope but keeps a safe return", () => {
    expect(validateMemoryVerseSearch({})).toEqual({});
    expect(validateMemoryVerseSearch({ book: "John", chapter: 3 })).toEqual({});
    expect(
      validateMemoryVerseSearch({
        book: "John",
        chapter: 3,
        startVerse: "x",
        return: "/memory",
      }),
    ).toEqual({ return: "/memory" });
  });

  it.each(["https://evil.com/memory", "/settings"])(
    "drops a return outside Memory: %s",
    (unsafe) => {
      expect(validateMemoryVerseSearch({ return: unsafe })).toEqual({});
    },
  );
});

describe("parseRefreshSearch", () => {
  it.each([true, 1, "1", "true"])("reads %j as refresh", (value) => {
    expect(parseRefreshSearch({ refresh: value })).toEqual({ refresh: true });
  });

  it.each([false, 0, "0", "false", "yes", "", undefined])(
    "ignores %j",
    (value) => {
      expect(parseRefreshSearch({ refresh: value })).toEqual({});
    },
  );

  it("ignores a missing refresh", () => {
    expect(parseRefreshSearch({})).toEqual({});
  });
});

describe("hasMemoryVerseScope", () => {
  it("needs book, chapter, and verses", () => {
    expect(hasMemoryVerseScope({})).toBe(false);
    expect(
      hasMemoryVerseScope({
        book: "John",
        chapter: 3,
        startVerse: 16,
        endVerse: 16,
      }),
    ).toBe(true);
  });
});

describe("validateMemoryTodaySearch", () => {
  it("keeps valid packId, only filter, queue item id, and safe return", () => {
    expect(validateMemoryTodaySearch({})).toEqual({});
    expect(
      validateMemoryTodaySearch({
        packId: "k57abc",
        only: "learning",
        item: "unified:k57abc",
        return: "/memory?panel=pack:k57abc",
      }),
    ).toEqual({
      packId: "k57abc",
      only: "learning",
      item: "unified:k57abc",
      return: "/memory?panel=pack:k57abc",
    });
    expect(
      validateMemoryTodaySearch({ only: "review", item: "Genesis|1|1|1" }),
    ).toEqual({
      only: "review",
      item: "Genesis|1|1|1",
    });
  });

  it("drops invalid packId, filter, item id, and unsafe return", () => {
    expect(
      validateMemoryTodaySearch({
        packId: "../settings",
        only: "practice",
        item: "../settings",
        return: "https://evil.com",
      }),
    ).toEqual({});
    expect(
      validateMemoryTodaySearch({ packId: 7, only: 1, item: "/memory" }),
    ).toEqual({});
  });
});

describe("validateMemoryPackSearch", () => {
  it("keeps from=verses and drops unknown or legacy parameters", () => {
    expect(validateMemoryPackSearch({ from: "verses" })).toEqual({
      from: "verses",
    });
    expect(
      validateMemoryPackSearch({
        from: "elsewhere",
        heartHint: "1",
        startPassage: true,
      }),
    ).toEqual({});
  });
});
