import { describe, expect, it } from "vitest";
import { verseRefKey } from "./verse-ref-key";

describe("verseRefKey", () => {
  it("formats refs as book|chapter|start|end", () => {
    expect(
      verseRefKey({ book: "John", chapter: 3, startVerse: 16, endVerse: 17 }),
    ).toBe("John|3|16|17");
  });

  it("distinguishes chapter-scoped refs from verse 1", () => {
    expect(
      verseRefKey({
        book: "John",
        chapter: 3,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      }),
    ).toBe("John|3|1|1|chapter");
  });
});
