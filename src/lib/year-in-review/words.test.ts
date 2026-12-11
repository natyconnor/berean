import { describe, expect, it } from "vitest";
import { findWordOfYear, pickLines, sentences } from "./words";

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

describe("pickLines", () => {
  const long =
    "Grace isn’t the reward at the end of the road, it’s the road itself.";
  const notes = [
    {
      id: "a",
      text: `Short grace line. ${long}`,
      createdAt: 1,
      updatedAt: 1,
      onFocus: false,
      revisited: false,
    },
    {
      id: "b",
      text: "This sentence about grace is long enough to count here.",
      createdAt: 2,
      updatedAt: 9,
      onFocus: false,
      revisited: true,
    },
    {
      id: "c",
      text: "On the verse of the year, grace was the whole point of it.",
      createdAt: 3,
      updatedAt: 3,
      onFocus: true,
      revisited: false,
    },
    {
      id: "d",
      text: "No mention of the word at all in this sentence here today.",
      createdAt: 4,
      updatedAt: 4,
      onFocus: true,
      revisited: true,
    },
  ];

  it("keeps 8–40 word sentences with the word, ranked focus, then revisited, then length", () => {
    const lines = pickLines(notes, "grace");
    expect(lines.map((l) => l.noteId)).toEqual(["c", "b", "a"]);
    expect(lines[2]?.sentence).toBe(long);
  });

  it("splits sentences on punctuation and line breaks", () => {
    expect(sentences("One here. Two there!\nThree")).toEqual([
      "One here.",
      "Two there!",
      "Three",
    ]);
  });
});
