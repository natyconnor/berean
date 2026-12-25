import { buildSampleInput } from "@/lib/year-in-review/fixture";
import type { YearInReviewInput } from "@/lib/year-in-review/types";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../convex/_generated/api";

/** Serves this input from the four yearInReview queries. */
export function mockYearQueries(input: YearInReviewInput) {
  const { notes, links, highlights, memory } = api.yearInReview;
  convexMock.query(notes).mockReturnValue(input.notes);
  convexMock.query(links).mockReturnValue(input.links);
  convexMock
    .query(highlights)
    .mockReturnValue({ highlights: input.highlights, hearts: input.hearts });
  convexMock.query(memory).mockReturnValue(input.memory);
}

/** The sample year with nothing but hearts. */
export function heartsOnlyInput(year: number): YearInReviewInput {
  return {
    ...buildSampleInput("full", year),
    notes: [],
    links: [],
    highlights: [],
    memory: { verses: [], passages: [] },
  };
}

/** A year with no activity: the sample happened the year after. */
export function emptyYearInput(year: number): YearInReviewInput {
  return { ...buildSampleInput("full", year + 1), year };
}
