import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildSampleInput } from "@/lib/year-in-review/fixture";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import { convexMock } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";
import { mockYearQueries } from "@/test/year-in-review-live-queries";

import { api } from "../../../convex/_generated/api";
import { useLiveYearInReview } from "./use-year-in-review";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const YEAR = 2026;

describe("useLiveYearInReview", () => {
  beforeEach(() => {
    sessionStorage.clear();
    const sample = buildSampleInput("full", YEAR);
    // Each book's text rebuilds the whole year, so keep it to a few books.
    mockYearQueries({
      ...sample,
      notes: [],
      highlights: sample.highlights.slice(0, 5),
      memory: { verses: [], passages: [] },
    });
    convexMock
      .action(api.esv.getChaptersBatch)
      .mockImplementation(({ book, chapters }) =>
        Promise.resolve(
          chapters.map((chapter) => ({
            chapter,
            data: esvChapter(`${book} ${chapter}`, ["In the beginning"]),
          })),
        ),
      );
  });

  // The link ring draws itself in again whenever it gets a new graph.
  it("keeps the same link graph while verse text loads", async () => {
    const models: YearInReviewModel[] = [];
    const { result } = renderHook(() => {
      const year = useLiveYearInReview(YEAR);
      if (year.model) models.push(year.model);
      return year;
    });
    await waitFor(() => {
      expect(result.current.copyright).toBe("ESV");
      expect(result.current.pendingChapters).toBe(0);
    });

    expect(new Set(models).size).toBeGreaterThan(2);
    expect(models[0]?.graph.links.length).toBeGreaterThan(0);
    expect(new Set(models.map((m) => m.graph)).size).toBe(1);
  });
});
