import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYirCard } from "@/test/render-yir-card";
import { ReciteCard } from "./cards-reflect";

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
