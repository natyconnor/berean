import { act, renderHook, waitFor } from "@testing-library/react";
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

function chapterData(book: string, chapter: number) {
  const verses = Array.from(
    { length: 40 },
    (_, i) => `${book} ${chapter}:${i + 1}`,
  );
  return esvChapter(`${book} ${chapter}`, verses);
}

describe("useLiveYearInReview", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    const sample = buildSampleInput("full", YEAR);
    mockYearQueries({
      ...sample,
      notes: sample.notes,
      highlights: sample.highlights,
      memory: sample.memory,
    });
    convexMock
      .action(api.esv.getPassage)
      .mockImplementation(({ query }: { query: string }) => {
        const [book = "John", chapter = "1"] = query.split(" ");
        return Promise.resolve(chapterData(book, Number(chapter)));
      });
  });

  it("keeps the same link graph while verse text loads", async () => {
    const models: YearInReviewModel[] = [];
    const { result } = renderHook(() => {
      const year = useLiveYearInReview(YEAR);
      if (year.model) models.push(year.model);
      return year;
    });
    await waitFor(() => {
      expect(result.current.copyright).toBe("ESV");
      expect(new Set(models).size).toBeGreaterThan(1);
    });

    expect(models[0]?.graph.links.length).toBeGreaterThan(0);
    expect(new Set(models.map((m) => m.graph)).size).toBe(1);
  });

  it("fetches at most three chapters, in parallel", async () => {
    const getPassage = convexMock.action(api.esv.getPassage);
    const started: string[] = [];
    getPassage.mockImplementation(({ query }: { query: string }) => {
      started.push(query);
      return new Promise((resolve) => {
        setTimeout(() => {
          const [book = "John", chapter = "1"] = query.split(" ");
          resolve(chapterData(book, Number(chapter)));
        }, 20);
      });
    });
    const { result } = renderHook(() => useLiveYearInReview(YEAR));
    await waitFor(() => expect(started.length).toBeGreaterThan(0));
    expect(started.length).toBeLessThanOrEqual(3);
    expect(getPassage.mock.calls.length).toBe(started.length);
    await waitFor(() => expect(result.current.copyright).toBe("ESV"));
  });

  it("keeps a successful chapter when another fails, and Retry fetches only that one", async () => {
    const getPassage = convexMock.action(api.esv.getPassage);
    getPassage.mockImplementation(({ query }: { query: string }) => {
      if (query.includes("Psalms"))
        return Promise.reject(new Error("ESV is down"));
      const [book = "John", chapter = "1"] = query.split(" ");
      return Promise.resolve(chapterData(book, Number(chapter)));
    });
    const { result } = renderHook(() => useLiveYearInReview(YEAR));
    await waitFor(() =>
      expect(result.current.model?.verse?.text).not.toBeNull(),
    );
    expect(result.current.chapterLoad("Psalms", 23)).toBe("failed");
    expect(result.current.chapterLoad("Romans", 8)).toBe("ready");

    const callsBeforeRetry = getPassage.mock.calls.length;
    let finishPsalms: (data: ReturnType<typeof chapterData>) => void = () => {
      throw new Error("retry was not awaited");
    };
    getPassage.mockImplementation(
      ({ query }: { query: string }) =>
        new Promise((resolve) => {
          const [book = "John", chapter = "1"] = query.split(" ");
          const data = chapterData(book, Number(chapter));
          if (query.includes("Psalms")) finishPsalms = resolve;
          else resolve(data);
        }),
    );
    act(() => {
      result.current.retryChapter("Psalms", 23);
    });
    expect(result.current.chapterLoad("Psalms", 23)).toBe("retrying");
    act(() => {
      finishPsalms(chapterData("Psalms", 23));
    });
    await waitFor(() =>
      expect(result.current.chapterLoad("Psalms", 23)).toBe("ready"),
    );
    expect(getPassage.mock.calls.length).toBe(callsBeforeRetry + 1);
    expect(result.current.model?.page?.lines).not.toBeNull();
  });

  it("reads a persisted chapter with no ESV request", async () => {
    const getPassage = convexMock.action(api.esv.getPassage);
    const { result, unmount } = renderHook(() => useLiveYearInReview(YEAR));
    await waitFor(() => expect(result.current.copyright).toBe("ESV"));
    const calls = getPassage.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    unmount();
    sessionStorage.clear();
    getPassage.mockClear();
    const again = renderHook(() => useLiveYearInReview(YEAR));
    await waitFor(() => expect(again.result.current.copyright).toBe("ESV"));
    expect(getPassage).not.toHaveBeenCalled();
    again.unmount();
  });
});
