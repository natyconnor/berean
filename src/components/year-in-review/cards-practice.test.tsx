import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BOOK_STATS } from "@/lib/year-in-review/books";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildYearInReview,
  type YearInReviewModel,
} from "@/lib/year-in-review/model";
import { renderYearInReviewCard as renderCard } from "@/test/render-year-in-review-card";
import { CarriedCard, LadderCard } from "./cards-practice";

/** The sample year with these practice totals. */
function withPractice(
  over: Partial<YearInReviewModel["memory"]>,
): YearInReviewModel {
  const model = buildYearInReview(buildSampleInput("full", 2026));
  return { ...model, memory: { ...model.memory, ...over } };
}

describe("CarriedCard", () => {
  it("shows roughly how long the reciting took", () => {
    renderCard(CarriedCard, withPractice({ minutes: 130, practiceDays: 40 }));
    expect(screen.getByText("Time reciting").nextSibling).toHaveTextContent(
      "About 2 hours, 10 minutes",
    );
    expect(
      screen.getByText("A typical practice day").nextSibling,
    ).toHaveTextContent("About 3 minutes");
  });

  it("leaves out the time lines when there's no time to report", () => {
    renderCard(CarriedCard, withPractice({ minutes: 0 }));
    expect(screen.getByRole("heading")).toHaveTextContent(/You recited/);
    expect(screen.queryByText("Time reciting")).not.toBeInTheDocument();
    expect(
      screen.queryByText("A typical practice day"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/0 minutes/)).not.toBeInTheDocument();
  });

  it("leaves out a volume that would read 0%", () => {
    const james = BOOK_STATS.find((b) => b.name === "James");
    if (!james) throw new Error("no James");
    const model = buildYearInReview(buildSampleInput("full", 2026));
    // Just past one James: the second volume is a sliver under 1%.
    const wordsRecited = james.words + 2;
    renderCard(CarriedCard, {
      ...model,
      memory: { ...model.memory, wordsRecited },
    });
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });
});

describe("LadderCard", () => {
  const withAverage = (days: number): YearInReviewModel => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    return { ...model, ladder: { ...model.ladder, avgDaysToMemorized: days } };
  };

  it("says “the same day” instead of about 0 days", () => {
    renderCard(LadderCard, withAverage(0.3));
    expect(
      screen.getByText(/went from first read to Memorized the same day\./),
    ).toBeInTheDocument();
    expect(screen.queryByText(/about 0 days/)).not.toBeInTheDocument();
  });

  it("gives the days when it took longer", () => {
    renderCard(LadderCard, withAverage(6.4));
    expect(
      screen.getByText(/took about 6 days from first read to Memorized/),
    ).toBeInTheDocument();
  });
});
