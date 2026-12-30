import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";

import { api } from "../../convex/_generated/api";
import type { EsvChapterData } from "../../shared/esv-api";
import { useCachedEsvQuery } from "./use-cached-esv-query";

const { logInteractionMock, cache, cacheReadGate } = vi.hoisted(() => ({
  logInteractionMock: vi.fn(),
  cache: new Map<string, unknown>(),
  /** Force the next N reads to miss (simulates a render-phase cache miss). */
  cacheReadGate: { missCount: 0 },
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));

vi.mock("@/lib/esv-passage-cache", () => ({
  getCachedPassage: (query: string) => {
    if (cacheReadGate.missCount > 0) {
      cacheReadGate.missCount -= 1;
      return null;
    }
    return cache.get(query) ?? null;
  },
  setCachedPassage: (query: string, data: unknown) => {
    cache.set(query, data);
  },
}));

vi.mock("@/lib/dev-log", () => ({
  logInteraction: logInteractionMock,
}));

const fetchPassageMock = convexMock.action(api.esv.getPassage);
const john1 = esvChapter("John 1", ["ok"]);

describe("useCachedEsvQuery", () => {
  beforeEach(() => {
    cache.clear();
    cacheReadGate.missCount = 0;
    logInteractionMock.mockReset();
  });

  it("keeps cached data visible when a stale request resolves later", async () => {
    cache.set("John 2", { verses: [{ number: 2, text: "Cached verse" }] });
    let resolveFirstRequest: ((value: EsvChapterData) => void) | null = null;
    fetchPassageMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFirstRequest = resolve;
        }),
    );

    const { result, rerender } = renderHook(
      ({ query }) => useCachedEsvQuery(query),
      { initialProps: { query: "John 1" } },
    );

    expect(result.current.loading).toBe(true);
    expect(fetchPassageMock).toHaveBeenCalledWith({ query: "John 1" });

    rerender({ query: "John 2" });
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toEqual({
      verses: [{ number: 2, text: "Cached verse" }],
    });

    await act(async () => {
      resolveFirstRequest?.(esvChapter("John 1", ["Stale verse"]));
      await Promise.resolve();
    });

    expect(result.current.data).toEqual({
      verses: [{ number: 2, text: "Cached verse" }],
    });
    expect(cache.get("John 1")).toBeUndefined();
  });

  it("retry refetches after a failed passage load", async () => {
    fetchPassageMock
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(john1);

    const { result } = renderHook(() => useCachedEsvQuery("John 1"));

    await waitFor(() => {
      expect(result.current.error).toBe("network");
    });

    act(() => result.current.retry());

    await waitFor(() => {
      expect(result.current.error).toBeNull();
      expect(result.current.data).toEqual(john1);
    });

    expect(fetchPassageMock).toHaveBeenCalledTimes(2);
    expect(fetchPassageMock).toHaveBeenLastCalledWith({ query: "John 1" });
  });

  it("shows a plain message when the server fails", async () => {
    fetchPassageMock.mockRejectedValue(
      new Error(
        "[CONVEX A(esv:getPassage)] [Request ID: 1] Server Error\n  Called by client",
      ),
    );

    const { result } = renderHook(() => useCachedEsvQuery("John 1"));

    await waitFor(() => {
      expect(result.current.error).toBe("Couldn't load passage");
    });
  });

  it("does not fetch when disabled and fetches once enabled", async () => {
    fetchPassageMock.mockResolvedValue(john1);
    const { result, rerender } = renderHook(
      ({ enabled }) => useCachedEsvQuery("John 1", { enabled }),
      { initialProps: { enabled: false } },
    );

    expect(fetchPassageMock).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(false);

    rerender({ enabled: true });
    await waitFor(() => {
      expect(result.current.data).toEqual(john1);
    });
    expect(fetchPassageMock).toHaveBeenCalledTimes(1);
  });

  it("fetches HTML data, caches it, and logs miss metrics", async () => {
    const fromHtml: EsvChapterData = {
      ...john1,
      verses: [{ number: 1, text: "from html", heading: "Title" }],
    };
    fetchPassageMock.mockResolvedValue(fromHtml);

    const { result } = renderHook(() => useCachedEsvQuery("John 1"));
    await waitFor(() => {
      expect(result.current.data).toEqual(fromHtml);
    });

    expect(fetchPassageMock).toHaveBeenCalledWith({ query: "John 1" });
    expect(cache.get("John 1")).toEqual(fromHtml);
    expect(logInteractionMock).toHaveBeenCalledWith(
      "reader",
      "esv-load",
      expect.objectContaining({
        query: "John 1",
        source: "html",
        cache: "miss",
        verseCount: 1,
        headingCount: 1,
        midHeadingCount: 0,
        textChars: 9,
      }),
    );
  });

  it("logs a cache hit with fetchMs 0", async () => {
    cache.set("John 1", {
      verses: [
        {
          number: 1,
          text: "cached",
          heading: "H",
          midHeadings: [{ text: "Mid", offset: 0 }],
        },
      ],
    });

    const { result } = renderHook(() => useCachedEsvQuery("John 1"));
    expect(result.current.data).not.toBeNull();
    expect(fetchPassageMock).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(logInteractionMock).toHaveBeenCalledWith("reader", "esv-load", {
        query: "John 1",
        source: "html",
        cache: "hit",
        fetchMs: 0,
        verseCount: 1,
        headingCount: 1,
        midHeadingCount: 1,
        textChars: 6,
      });
    });
  });

  it("clears loading when the effect finds a cache hit after render missed", async () => {
    const cachedData = { verses: [{ number: 1, text: "cached" }] };
    cache.set("John 1", cachedData);
    cacheReadGate.missCount = 1;

    const { result } = renderHook(() => useCachedEsvQuery("John 1"));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.data).toEqual(cachedData);
    });

    expect(fetchPassageMock).not.toHaveBeenCalled();
  });
});
