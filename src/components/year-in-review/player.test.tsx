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

describe("YearInReviewPlayer chrome", () => {
  it("has no Storyboard, card notes, skipped count, or Share buttons", () => {
    render(<YearInReviewPlayer model={withText} />);
    expect(
      screen.queryByRole("heading", { name: "Storyboard" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/cards,/)).not.toBeInTheDocument();
    expect(screen.queryByText(/skipped/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share your year" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/of \d+/)).toBeInTheDocument();
    expect(document.querySelector(".below")).toBeNull();
    expect(document.querySelector(".foot")).toBeNull();
  });
});

describe("YearInReviewPlayer deep links", () => {
  it("opens the time-to-learn card from ?card=strength", () => {
    expect(withText.cards.find((c) => c.id === "strength")?.shown).toBe(true);
    render(<YearInReviewPlayer model={withText} initialCard="strength" />);
    expect(shownCard()).toBe("strength");
    expect(
      screen.getByRole("heading", { name: "Average time to learn a verse" }),
    ).toBeInTheDocument();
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
