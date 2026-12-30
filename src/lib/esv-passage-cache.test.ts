import { beforeEach, describe, expect, it } from "vitest";

import { esvChapter } from "@/test/fixtures";

import {
  getCachedPassage,
  getPersistedPassage,
  readYearInReviewPassage,
  setCachedPassage,
  writeYearInReviewPassage,
} from "./esv-passage-cache";

describe("getCachedPassage", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("returns the same object until the stored chapter changes", () => {
    setCachedPassage("John 1", esvChapter("John 1", ["first"]));
    const first = getCachedPassage("John 1");
    expect(first).toEqual(esvChapter("John 1", ["first"]));
    expect(getCachedPassage("John 1")).toBe(first);

    setCachedPassage("John 1", esvChapter("John 1", ["second"]));
    expect(getCachedPassage("John 1")).toEqual(
      esvChapter("John 1", ["second"]),
    );
  });

  it("finds a chapter cached after a miss, and misses once it is gone", () => {
    expect(getCachedPassage("John 2")).toBeNull();
    setCachedPassage("John 2", esvChapter("John 2", ["text"]));
    expect(getCachedPassage("John 2")).not.toBeNull();
    sessionStorage.clear();
    expect(getCachedPassage("John 2")).toBeNull();
  });
});

describe("Year in Review chapter cache", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("survives a new tab after sessionStorage is cleared", () => {
    writeYearInReviewPassage("John 3", esvChapter("John 3", ["For God"]));
    sessionStorage.clear();
    expect(getCachedPassage("John 3")).toBeNull();
    expect(getPersistedPassage("John 3")).toEqual(
      esvChapter("John 3", ["For God"]),
    );
    expect(readYearInReviewPassage("John 3")).toEqual(
      esvChapter("John 3", ["For God"]),
    );
    expect(getCachedPassage("John 3")).not.toBeNull();
  });
});
