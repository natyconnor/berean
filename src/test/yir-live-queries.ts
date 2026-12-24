import { buildSampleInput } from "@/lib/year-in-review/fixture";
import type { YirInput } from "@/lib/year-in-review/types";

/**
 * Stand-ins for `api.yearInReview.*`, for tests that mock the generated api
 * with names and serve `useQuery` from {@link yirQueryResult}.
 */
export const YIR_QUERY_API = {
  yearInReview: {
    notes: "yearInReview.notes",
    links: "yearInReview.links",
    highlights: "yearInReview.highlights",
    memory: "yearInReview.memory",
    availableYears: "yearInReview.availableYears",
    getYearState: "yearInReview.getYearState",
    dismissModal: "yearInReview.dismissModal",
    markOpened: "yearInReview.markOpened",
    recheckYear: "yearInReview.recheckYear",
  },
  esv: { getChaptersBatch: "esv.getChaptersBatch" },
};

/** What each yearInReview query returns for this input. */
export function yirQueryResult(input: YirInput, name: unknown): unknown {
  switch (name) {
    case YIR_QUERY_API.yearInReview.notes:
      return input.notes;
    case YIR_QUERY_API.yearInReview.links:
      return input.links;
    case YIR_QUERY_API.yearInReview.highlights:
      return { highlights: input.highlights, hearts: input.hearts };
    case YIR_QUERY_API.yearInReview.memory:
      return input.memory;
    default:
      return undefined;
  }
}

/** The sample year with nothing but hearts. */
export function heartsOnlyInput(year: number): YirInput {
  return {
    ...buildSampleInput("full", year),
    notes: [],
    links: [],
    highlights: [],
    memory: { verses: [], passages: [] },
  };
}

/** A year with no activity: the sample happened the year after. */
export function emptyYearInput(year: number): YirInput {
  return { ...buildSampleInput("full", year + 1), year };
}
