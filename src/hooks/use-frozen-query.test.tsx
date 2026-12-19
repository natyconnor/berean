import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/lib/memory-scheduler";
import {
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";

import { useFrozenQuery } from "./use-frozen-query";
import {
  getFrozenQueryClockReset,
  resetSessionNowForTests,
  useLiveNow,
} from "./use-live-now";

const { useQueryMock } = vi.hoisted(() => ({
  useQueryMock: vi.fn(),
}));

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: (...args: unknown[]) => useQueryMock(...args) as unknown,
}));

const QUERY = "savedVerses.listAll" as never;

describe("useFrozenQuery", () => {
  beforeEach(() => {
    useQueryMock.mockReset();
    resetSessionNowForTests();
    resetServerClockForTests();
  });
  afterEach(() => {
    resetSessionNowForTests();
    resetServerClockForTests();
    vi.useRealTimers();
  });

  it("skips after the first result and ignores later live values", () => {
    const live = { current: ["first"] as string[] | undefined };
    useQueryMock.mockImplementation((_query: unknown, args: unknown) =>
      args === "skip" ? undefined : live.current,
    );

    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: number }) =>
        useFrozenQuery(QUERY, { now: 1 } as never, resetKey),
      { initialProps: { resetKey: 0 } },
    );

    expect(result.current).toEqual(["first"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");

    live.current = ["stale-update"];
    rerender({ resetKey: 0 });
    expect(result.current).toEqual(["first"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");
  });

  it("re-subscribes when resetKey changes", () => {
    const liveByGeneration = new Map<number, string[]>([
      [0, ["page-one"]],
      [1, ["page-two"]],
    ]);
    useQueryMock.mockImplementation((_query: unknown, args: unknown) => {
      if (args === "skip") return undefined;
      const generation = (args as { generation: number }).generation;
      return liveByGeneration.get(generation);
    });

    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: number }) =>
        useFrozenQuery(
          QUERY,
          { now: 1, generation: resetKey } as never,
          resetKey,
        ),
      { initialProps: { resetKey: 0 } },
    );

    expect(result.current).toEqual(["page-one"]);

    rerender({ resetKey: 1 });
    expect(result.current).toEqual(["page-two"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");
  });

  it("does not subscribe when args are skip", () => {
    useQueryMock.mockReturnValue(["should-not-use"]);

    const { result } = renderHook(() => useFrozenQuery(QUERY, "skip"));

    expect(result.current).toBeUndefined();
    expect(useQueryMock).toHaveBeenCalledWith(QUERY, "skip");
  });

  it("re-subscribes once when the first gap lands on a different day", () => {
    const start = Date.UTC(2026, 9, 7, 16, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(start);
    const live = { current: ["device-day"] as string[] | undefined };
    useQueryMock.mockImplementation((_query: unknown, args: unknown) =>
      args === "skip" ? undefined : live.current,
    );

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now } as never);
    });
    expect(result.current).toEqual(["device-day"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");

    live.current = ["checked-day"];
    act(() => {
      setServerClockGap(-DAY_MS);
    });
    expect(result.current).toEqual(["checked-day"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");

    live.current = ["reconnect"];
    act(() => {
      setServerClockGap(-DAY_MS + 40);
    });
    expect(result.current).toEqual(["checked-day"]);
    unmount();
  });

  it("subscribes with the checked clock when the gap arrived before mount", () => {
    const start = Date.UTC(2026, 9, 7, 16, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(start);
    setServerClockGap(-DAY_MS);
    useQueryMock.mockImplementation((_query: unknown, args: unknown) =>
      args === "skip" ? undefined : { now: (args as { now: number }).now },
    );

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now } as never);
    });
    expect(result.current).toEqual({ now: start - DAY_MS });
    expect(getFrozenQueryClockReset()).toBe(1);
    unmount();
  });

  it("keeps the frozen queue when the first gap stays on the same day", () => {
    const start = Date.UTC(2026, 9, 7, 16, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(start);
    const live = { current: ["first"] as string[] | undefined };
    useQueryMock.mockImplementation((_query: unknown, args: unknown) =>
      args === "skip" ? undefined : live.current,
    );

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now } as never);
    });
    live.current = ["should-not-use"];
    act(() => {
      setServerClockGap(50);
    });
    expect(result.current).toEqual(["first"]);
    expect(useQueryMock).toHaveBeenLastCalledWith(QUERY, "skip");
    unmount();
  });
});
