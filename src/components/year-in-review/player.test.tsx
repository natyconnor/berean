import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { YearInReviewPlayer } from "./player";

const input = buildSampleInput("full", 2026);
/** Before Bible text loads: cards that quote it aren't in the deck yet. */
const withoutText = buildYearInReview({ ...input, texts: new Map() });
const withText = buildYearInReview(input);

const shownCard = () =>
  document.querySelector(".card")?.getAttribute("data-card");

describe("YearInReviewPlayer deep links", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  it("opens a linked card once it joins the deck", () => {
    expect(withoutText.cards.find((c) => c.id === "page")?.shown).toBe(false);
    const { rerender } = render(
      <YearInReviewPlayer model={withoutText} initialCard="page" />,
    );
    expect(shownCard()).toBe("open");
    rerender(<YearInReviewPlayer model={withText} initialCard="page" />);
    expect(shownCard()).toBe("page");
  });

  it("doesn't pull the person back once they've moved on", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <YearInReviewPlayer model={withoutText} initialCard="page" />,
    );
    await user.click(screen.getByRole("button", { name: "Next card" }));
    const moved = shownCard();
    expect(moved).not.toBe("open");
    rerender(<YearInReviewPlayer model={withText} initialCard="page" />);
    expect(shownCard()).toBe(moved);
  });
});
