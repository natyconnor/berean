import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { StrengthCard } from "./cards-memory";

function sample() {
  return buildYearInReview(buildSampleInput("full", 2026));
}

describe("StrengthCard", () => {
  it("shows both Memorized and Mastered rows when both averages exist", () => {
    renderYearInReviewCard(StrengthCard, {
      ...sample(),
      timeToLearn: {
        memorizedDays: 12,
        masteredDays: 48,
        memorizedCount: 4,
        masteredCount: 2,
      },
    });
    expect(
      screen.getByRole("heading", { name: "Average time to learn a verse" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "12 days to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "48 days to Mastered" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("How long they hold")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Play" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("shows only the Memorized row when no verse was mastered this year", () => {
    renderYearInReviewCard(StrengthCard, {
      ...sample(),
      timeToLearn: {
        memorizedDays: 12,
        masteredDays: null,
        memorizedCount: 3,
        masteredCount: 0,
      },
    });
    expect(
      screen.getByRole("group", { name: "12 days to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("group", { name: /to Mastered/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("reads 0 as the same day, 1 as 1 day, and 2+ as N days", () => {
    renderYearInReviewCard(StrengthCard, {
      ...sample(),
      timeToLearn: {
        memorizedDays: 0,
        masteredDays: 1,
        memorizedCount: 2,
        masteredCount: 1,
      },
    });
    expect(
      screen.getByRole("group", { name: "the same day to Memorized" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "1 day to Mastered" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("0 days")).not.toBeInTheDocument();
  });

  it("puts the stats under the title and a Day 1 calendar in the vis", () => {
    renderYearInReviewCard(StrengthCard, {
      ...sample(),
      timeToLearn: {
        memorizedDays: 2,
        masteredDays: 86,
        memorizedCount: 4,
        masteredCount: 2,
      },
    });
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
    expect(document.querySelectorAll("[data-learn-day]")).toHaveLength(98);
    expect(document.querySelector('[data-learn-day="2"]')).toHaveAttribute(
      "data-learn-fill",
      "memo",
    );
    expect(document.querySelector('[data-learn-day="2"]')).toHaveAttribute(
      "data-learn-ring",
      "memo",
    );
    expect(document.querySelector('[data-learn-day="3"]')).toHaveAttribute(
      "data-learn-fill",
      "mast",
    );
    expect(document.querySelector('[data-learn-day="86"]')).toHaveAttribute(
      "data-learn-ring",
      "mast",
    );
    expect(document.querySelector('[data-learn-day="87"]')).toHaveAttribute(
      "data-learn-fill",
      "unlit",
    );
  });

  it("omits green squares when only Memorized is shown", () => {
    renderYearInReviewCard(StrengthCard, {
      ...sample(),
      timeToLearn: {
        memorizedDays: 12,
        masteredDays: null,
        memorizedCount: 3,
        masteredCount: 0,
      },
    });
    expect(document.querySelectorAll('[data-learn-fill="mast"]')).toHaveLength(
      0,
    );
    expect(document.querySelector('[data-learn-day="12"]')).toHaveAttribute(
      "data-learn-ring",
      "memo",
    );
    expect(
      screen.queryByRole("group", { name: /to Mastered/ }),
    ).not.toBeInTheDocument();
  });
});
