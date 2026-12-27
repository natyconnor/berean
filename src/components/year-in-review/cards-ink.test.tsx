import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { PoemCard } from "./cards-ink";

describe("PoemCard", () => {
  const model = buildYearInReview(buildSampleInput("reduced", 2026));

  /** Renders the poem with one copy `poemHeight` tall in a 400px box. */
  function marksShown(poemHeight: number): number {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(
      poemHeight,
    );
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
    const { container } = renderYearInReviewCard(PoemCard, model);
    return container.querySelectorAll("mark").length;
  }

  afterEach(() => vi.restoreAllMocks());

  it("shows each highlight once when they all fit in the box", () => {
    expect(marksShown(300)).toBe(model.phrases.length);
  });

  it("repeats the highlights to scroll in a loop when they don't fit", () => {
    expect(marksShown(900)).toBe(model.phrases.length * 2);
  });
});
