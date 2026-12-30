import { renderHook } from "@testing-library/react";
import {
  usePaginatedQuery,
  useQuery as useCachedQuery,
} from "convex-helpers/react/cache";
import {
  useAction,
  useConvex,
  useConvexAuth,
  useMutation,
  useQuery,
} from "convex/react";
import { describe, expect, it, vi } from "vitest";

import { api } from "../../convex/_generated/api";
import { convexMock, LOADING, pageOf, takeMistakes } from "./convex-mock";
import { memoryStats } from "./fixtures";

vi.mock("convex/react", () => import("./convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("./convex-mock"));

const statsArgs = { now: 1 };

describe("convexMock queries", () => {
  it("serves the same result to both useQuery imports and the client", async () => {
    const stats = memoryStats({ mastered: 2 });
    const query = convexMock.query(api.verseMemory.memoryStats);
    query.mockReturnValue(stats);

    const { result } = renderHook(() => ({
      direct: useQuery(api.verseMemory.memoryStats, statsArgs),
      cached: useCachedQuery(api.verseMemory.memoryStats, statsArgs),
      client: useConvex(),
    }));

    expect(result.current.direct).toBe(stats);
    expect(result.current.cached).toBe(stats);
    await expect(
      result.current.client.query(api.verseMemory.memoryStats, statsArgs),
    ).resolves.toBe(stats);
    expect(query).toHaveBeenCalledWith(statsArgs);
  });

  it("throws the name of a query the test didn't set up", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      renderHook(() => useQuery(api.verseMemory.memoryStats, statsArgs)),
    ).toThrow(
      "api.verseMemory.memoryStats was called, but this test didn't set it up.",
    );
    expect(takeMistakes()).toHaveLength(1);
    vi.mocked(console.error).mockRestore();
  });

  it("is loading only when the test says LOADING", () => {
    const query = convexMock.query(api.verseMemory.memoryStats);
    query.mockReturnValue(LOADING);
    const { result, rerender } = renderHook(() =>
      useQuery(api.verseMemory.memoryStats, statsArgs),
    );
    expect(result.current).toBeUndefined();

    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockImplementation(() => undefined as never);
    expect(() => rerender()).toThrow("returned undefined");
    expect(takeMistakes()).toHaveLength(1);
    vi.mocked(console.error).mockRestore();
  });

  it("needs no setup for a skipped query, and records the skip", () => {
    const { result } = renderHook(() =>
      useQuery(api.verseMemory.memoryStats, "skip"),
    );
    expect(result.current).toBeUndefined();
    expect(convexMock.lastQueryArgs(api.verseMemory.memoryStats)).toBe("skip");
    expect(
      convexMock.query(api.verseMemory.memoryStats),
    ).not.toHaveBeenCalled();
  });
});

describe("convexMock paginated queries", () => {
  const listHearted = convexMock.query(api.savedVerses.listHearted);
  const usePage = () =>
    usePaginatedQuery(api.savedVerses.listHearted, {}, { initialNumItems: 5 });

  it.each<{ result: ReturnType<typeof listHearted>; status: string }>([
    { result: LOADING, status: "LoadingFirstPage" },
    { result: pageOf([], false), status: "CanLoadMore" },
    { result: pageOf([]), status: "Exhausted" },
  ])("reports $status", ({ result, status }) => {
    listHearted.mockReturnValue(result);
    const { result: hook } = renderHook(usePage);
    expect(hook.current).toMatchObject({ results: [], status });
    expect(listHearted).toHaveBeenCalledWith({
      paginationOpts: { numItems: 5, cursor: null },
    });
    expect(convexMock.lastQueryArgs(api.savedVerses.listHearted)).toEqual({});
    hook.current.loadMore(5);
    expect(convexMock.loadMore).toHaveBeenCalledWith(5);
  });
});

describe("convexMock mutations and actions", () => {
  const markCelebrated = convexMock.mutation(api.passageMemory.markCelebrated);

  it("hands components the mock the test holds", async () => {
    markCelebrated.mockResolvedValue(null);
    const getPassage = convexMock.action(api.esv.getPassage);
    const { result } = renderHook(() => ({
      mutation: useMutation(api.passageMemory.markCelebrated),
      action: useAction(api.esv.getPassage),
    }));
    expect(result.current.mutation).toBe(markCelebrated);
    expect(result.current.action).toBe(getPassage);
    await expect(
      result.current.mutation({ packId: "pack_1" as never }),
    ).resolves.toBeNull();
  });

  it("forgets the previous test, and reports an error a component would swallow", async () => {
    expect(markCelebrated).not.toHaveBeenCalled();
    const { result } = renderHook(() =>
      useMutation(api.passageMemory.markCelebrated),
    );
    await result.current({ packId: "pack_1" as never }).catch(() => {});
    expect(takeMistakes()).toEqual([
      expect.stringContaining("api.passageMemory.markCelebrated was called"),
    ]);
  });
});

it("signs the viewer in by default", () => {
  const { result } = renderHook(() => useConvexAuth());
  expect(result.current).toEqual({ isAuthenticated: true, isLoading: false });
});

it("tells the client's subscribers when the connection changes", () => {
  const { result } = renderHook(() => useConvex());
  const client = result.current;
  const listener = vi.fn();
  expect(client.connectionState().isWebSocketConnected).toBe(true);

  const unsubscribe = client.subscribeToConnectionState(listener);
  convexMock.setConnected(false);
  expect(client.connectionState().isWebSocketConnected).toBe(false);
  expect(listener).toHaveBeenLastCalledWith(
    expect.objectContaining({ isWebSocketConnected: false }),
  );

  unsubscribe();
  convexMock.setConnected(true);
  expect(listener).toHaveBeenCalledOnce();
});

it("rejects misspelled functions and wrong results at typecheck", () => {
  // @ts-expect-error -- no such function
  convexMock.query(api.verseMemory.memoryStatz);
  convexMock
    .query(api.verseMemory.memoryStats)
    // @ts-expect-error -- counts are missing
    .mockReturnValue({ mastered: 1 });
});
