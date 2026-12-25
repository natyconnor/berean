import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BOOK_STATS } from "@/lib/year-in-review/books";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import {
  buildYearInReview,
  type YearInReviewModel,
} from "@/lib/year-in-review/model";
import type { YearInReviewInput } from "@/lib/year-in-review/types";
import { renderYearInReviewCard as renderCard } from "@/test/render-year-in-review-card";
import { CarriedCard, LadderCard } from "./cards-practice";

/** The sample year, with tries that recorded no time. */
function untimed(): YearInReviewInput {
  const input = buildSampleInput("full", 2026);
  const strip = <T extends { durationMs?: number }>(tries: T[]) =>
    tries.map((t) => ({ ...t, durationMs: undefined }));
  return {
    ...input,
    memory: {
      ...input.memory,
      verses: input.memory.verses.map((v) => ({ ...v, tries: strip(v.tries) })),
      passages: input.memory.passages.map((p) => ({
        ...p,
        tries: strip(p.tries),
      })),
    },
  };
}

describe("CarriedCard", () => {
  it("shows the time spent when there is some", () => {
    renderCard(CarriedCard, buildYearInReview(buildSampleInput("full", 2026)));
    expect(screen.getByText("Time reciting")).toBeInTheDocument();
    expect(screen.getByText("A typical practice day")).toBeInTheDocument();
  });

  it("leaves out the time lines when there's no time to report", () => {
    renderCard(CarriedCard, buildYearInReview(untimed()));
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
