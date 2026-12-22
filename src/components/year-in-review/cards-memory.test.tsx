import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYirCard } from "@/test/render-yir-card";
import { StrengthCard } from "./cards-memory";

function sample() {
  return buildYearInReview(buildSampleInput("full", 2026));
}

describe("StrengthCard", () => {
  it("shows both Memorized and Mastered rows when both averages exist", () => {
    renderYirCard(StrengthCard, {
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
    renderYirCard(StrengthCard, {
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
    renderYirCard(StrengthCard, {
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
});
