import { describe, expect, it } from "vitest";

import {
  canonicalPassageId,
  passageVerseSearchIsInvalid,
} from "./passage-path";

describe("canonicalPassageId", () => {
  it("normalizes book casing, spacing, and multi-word names to canonical slugs", () => {
    expect(canonicalPassageId("john-3")).toBe("John-3");
    expect(canonicalPassageId("songofsolomon-1")).toBe("SongOfSolomon-1");
    expect(canonicalPassageId("Song of Solomon-8")).toBe("SongOfSolomon-8");
    expect(canonicalPassageId("1john-5")).toBe("1John-5");
    expect(canonicalPassageId("1 corinthians-13")).toBe("1Corinthians-13");
    expect(canonicalPassageId("psalms-150")).toBe("Psalms-150");
  });

  it("rejects out-of-bounds chapters and malformed chapter slugs", () => {
    expect(canonicalPassageId("Jude-2")).toBeNull();
    expect(canonicalPassageId("Genesis-51")).toBeNull();
    expect(canonicalPassageId("John-0")).toBeNull();
    expect(canonicalPassageId("John-01")).toBeNull();
    expect(canonicalPassageId("John-1.5")).toBeNull();
    expect(canonicalPassageId("John-")).toBeNull();
    expect(canonicalPassageId("-1")).toBeNull();
    expect(canonicalPassageId("NotABook-1")).toBeNull();
  });
});

describe("passageVerseSearchIsInvalid", () => {
  it("ignores non-passage paths and absent startVerse", () => {
    expect(passageVerseSearchIsInvalid("/memory", "?startVerse=999")).toBe(
      false,
    );
    expect(passageVerseSearchIsInvalid("/passage/John-3", "")).toBe(false);
    expect(
      passageVerseSearchIsInvalid("/passage/John-3", "?endVerse=999"),
    ).toBe(false);
  });

  it("validates startVerse and endVerse against chapter verse bounds", () => {
    expect(
      passageVerseSearchIsInvalid("/passage/Jude-1", "?startVerse=25"),
    ).toBe(false);
    expect(
      passageVerseSearchIsInvalid("/passage/Jude-1", "?startVerse=26"),
    ).toBe(true);
    expect(
      passageVerseSearchIsInvalid(
        "/passage/John-3",
        "?startVerse=16&endVerse=36",
      ),
    ).toBe(false);
    expect(
      passageVerseSearchIsInvalid(
        "/passage/John-3",
        "?startVerse=16&endVerse=37",
      ),
    ).toBe(true);
  });

  it("allows an endVerse before startVerse, which the route clamps", () => {
    expect(
      passageVerseSearchIsInvalid(
        "/passage/John-3",
        "?startVerse=16&endVerse=10",
      ),
    ).toBe(false);
  });

  it.each([
    ["/passage/John-3", "?startVerse=0"],
    ["/passage/John-3", "?startVerse=abc"],
    ["/passage/John-3", "?startVerse=1&endVerse=0"],
    ["/passage/NotABook-1", "?startVerse=1"],
  ])("rejects %s%s", (path, search) => {
    expect(passageVerseSearchIsInvalid(path, search)).toBe(true);
  });
});
