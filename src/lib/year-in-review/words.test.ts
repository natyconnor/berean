import { describe, expect, it } from "vitest";
import { findWordOfYear, sentences } from "./words";

describe("findWordOfYear", () => {
  it("counts a word once per item and needs two sources", () => {
    const word = findWordOfYear([
      {
        id: "n1",
        source: "notes",
        text: "Grace, grace, grace and more grace.",
      },
      { id: "n2", source: "notes", text: "Peace again. Peace. Peace." },
      { id: "n3", source: "notes", text: "Peace in the morning." },
      {
        id: "h1",
        source: "highlights",
        text: "My grace is sufficient for you",
      },
      { id: "v1", source: "verses", text: "full of grace and truth" },
    ]);
    expect(word?.word).toBe("grace");
    expect(word?.counts).toEqual({ notes: 1, highlights: 1, verses: 1 });
  });

  it("merges plurals and skips common words", () => {
    const word = findWordOfYear([
      { id: "n1", source: "notes", text: "His mercies are new." },
      { id: "n2", source: "notes", text: "The Lord and God of mercy." },
      { id: "h1", source: "highlights", text: "mercy and the Lord God" },
    ]);
    expect(word?.word).toBe("mercy");
  });

  it("ignores quoted verse lines inside notes", () => {
    expect(
      findWordOfYear([
        { id: "n1", source: "notes", text: "> shepherd\n> shepherd" },
        { id: "n2", source: "notes", text: "> shepherd" },
        { id: "h1", source: "highlights", text: "shepherd" },
      ]),
    ).toBeNull();
  });
});

describe("sentences", () => {
  it("splits sentences on punctuation and line breaks", () => {
    expect(sentences("One here. Two there!\nThree")).toEqual([
      "One here.",
      "Two there!",
      "Three",
    ]);
  });
});
