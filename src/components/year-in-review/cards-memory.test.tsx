import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { StrengthCard } from "./cards-memory";

function renderStrength(memorizedDays: number, masteredDays: number | null) {
  renderYearInReviewCard(StrengthCard, {
    ...buildYearInReview(buildSampleInput("full", 2026)),
    timeToLearn: { memorizedDays, masteredDays },
  });
}

describe("StrengthCard", () => {
  it("shows both Memorized and Mastered rows when both averages exist", () => {
    renderStrength(12, 48);
    expect(
      screen.getByRole("heading", { name: "Average time to learn a verse" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "12 days to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "48 days to Mastered" }),
    ).toBeInTheDocument();
  });

  it("shows only Memorized when no verse was mastered this year", () => {
    renderStrength(12, null);
    expect(
      screen.getByRole("group", { name: "12 days to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /to Mastered/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    expect(document.querySelector('[data-learn-fill="mast"]')).toBeNull();
  });

  it("reads 0 as the same day, 1 as 1 day, and 2+ as N days", () => {
    renderStrength(0, 1);
    expect(
      screen.getByRole("group", { name: "the same day to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "1 day to Mastered" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("0 days")).not.toBeInTheDocument();
  });

  it("puts the stats under the title and a Day 1 calendar in the vis", () => {
    renderStrength(2, 86);
    const heading = screen.getByRole("heading", {
      name: "Average time to learn a verse",
    });
    const cal = document.querySelector(".learn-cal");
    expect(cal).toHaveAttribute("aria-hidden", "true");
    expect(
      heading.compareDocumentPosition(cal ?? heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText("Day 1")).toBeInTheDocument();
    const lastDay = document.querySelector('[data-learn-day="86"]');
    expect(lastDay).toHaveAttribute("data-learn-fill", "mast");
    expect(lastDay).toHaveAttribute("data-learn-ring", "mast");
  });
});
