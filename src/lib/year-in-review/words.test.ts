import { describe, expect, it } from "vitest";
import { excerptAround, findWordOfYear, sentences } from "./words";

describe("findWordOfYear", () => {
  it("counts a word once per note and needs it in two notes", () => {
    const word = findWordOfYear([
      {
        id: "n1",
        text: "Grace, grace, grace and more grace.",
      },
      { id: "n2", text: "Peace again. Peace. Peace." },
      { id: "n3", text: "Peace in the morning." },
    ]);
    expect(word?.word).toBe("peace");
    expect(word?.count).toBe(2);
  });

  it("skips a word that only appears in one note", () => {
    expect(
      findWordOfYear([
        { id: "n1", text: "Grace, grace, grace and more grace." },
        { id: "n2", text: "Peace in the morning." },
      ]),
    ).toBeNull();
  });

  it("merges plurals and skips common words", () => {
    const word = findWordOfYear([
      { id: "n1", text: "His mercies are new." },
      { id: "n2", text: "The Lord and God of mercy." },
    ]);
    expect(word?.word).toBe("mercy");
  });

  it("ignores quoted verse lines inside notes", () => {
    expect(
      findWordOfYear([
        { id: "n1", text: "> shepherd\n> shepherd" },
        { id: "n2", text: "> shepherd" },
        { id: "n3", text: "A thought with no repeat." },
      ]),
    ).toBeNull();
  });
});

describe("excerptAround", () => {
  const note =
    "Over and over I kept coming back to the promise that all things work together for good for those who love him, even within seasons when peace felt far away.";

  it("cuts only between words, with an ellipsis at each cut", () => {
    expect(excerptAround(note, "good")).toBe(
      "…that all things work together for good for those who love him, even within seasons when…",
    );
  });

  it("finds a form of the word that was merged into it", () => {
    expect(
      excerptAround(
        "Every morning this spring I sat by the window with the same page open, and it still surprised me how his mercies never run out.",
        "mercy",
      ),
    ).toContain("mercies");
  });

  it("leaves a short note whole", () => {
    expect(excerptAround("All things work for good.", "good")).toBe(
      "All things work for good.",
    );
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
