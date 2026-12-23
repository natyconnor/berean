import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYirCard } from "@/test/render-yir-card";
import { EndCard, ReciteCard, VerseCard, WordCard } from "./cards-reflect";

const WHY = "One you know by heart";

/** Small counts, with the verse of the year (Romans 8:28) not memorized. */
function verseOfYearNotMemorized() {
  const input = buildSampleInput("reduced", 2026);
  const verses = input.memory.verses.filter(
    (v) =>
      !(
        v.ref.book === "Romans" &&
        v.ref.chapter === 8 &&
        v.ref.startVerse <= 28 &&
        v.ref.endVerse >= 28
      ),
  );
  return buildYearInReview({ ...input, memory: { ...input.memory, verses } });
}

describe("ReciteCard", () => {
  it("says why when it asks for a verse other than the verse of the year", () => {
    const model = verseOfYearNotMemorized();
    expect(model.verse?.label).toBe("Romans 8:28");
    renderYirCard(ReciteCard, model);
    expect(screen.getByText(WHY)).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Can you still say Romans 12:1?",
    );
  });

  it("adds no line when it asks for the verse of the year", () => {
    renderYirCard(
      ReciteCard,
      buildYearInReview(buildSampleInput("reduced", 2026)),
    );
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Can you still say Romans 8:28?",
    );
    expect(screen.queryByText(WHY)).not.toBeInTheDocument();
  });
});

describe("share stubs", () => {
  it("keeps Replay on the last card and hides Share your year", () => {
    renderYirCard(EndCard, buildYearInReview(buildSampleInput("full", 2026)));
    expect(screen.getByRole("button", { name: "Replay" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share your year" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share" }),
    ).not.toBeInTheDocument();
  });

  it("does not put a Share button on the verse of the year", () => {
    renderYirCard(VerseCard, buildYearInReview(buildSampleInput("full", 2026)));
    expect(
      screen.queryByRole("button", { name: "Share" }),
    ).not.toBeInTheDocument();
  });
});

describe("WordCard", () => {
  it("puts one pair of quote marks around a highlight that opens a quotation", () => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    if (!model.word) throw new Error("no word of the year");
    const examples = {
      ...model.word.examples,
      highlights: [
        { text: "“For God so loved the world", meta: "John 3:16" },
        { text: "“The LORD is my portion,”", meta: "Lamentations 3:24" },
      ],
    };
    renderYirCard(WordCard, {
      ...model,
      word: { ...model.word, examples },
    });
    const items = screen
      .getAllByRole("listitem")
      .map((li) => li.firstChild?.textContent);
    expect(items).toContain("“For God so loved the world”");
    expect(items).toContain("“The LORD is my portion,”");
    expect(items.some((t) => /““|””/.test(t ?? ""))).toBe(false);
  });
});
