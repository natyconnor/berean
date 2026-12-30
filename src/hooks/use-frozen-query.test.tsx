import { act, renderHook } from "@testing-library/react";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS } from "@/lib/memory-scheduler";
import {
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";
import { convexMock } from "@/test/convex-mock";

import { useFrozenQuery } from "./use-frozen-query";
import {
  getFrozenQueryClockReset,
  resetSessionNowForTests,
  useLiveNow,
} from "./use-live-now";

vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const QUERY = makeFunctionReference<
  "query",
  { now: number; generation?: number },
  string[] | { now: number }
>("test:query");
const query = convexMock.query(QUERY);

describe("useFrozenQuery", () => {
  beforeEach(() => {
    resetSessionNowForTests();
    resetServerClockForTests();
  });
  afterEach(() => {
    resetSessionNowForTests();
    resetServerClockForTests();
    vi.useRealTimers();
  });

  it("skips after the first result and ignores later live values", () => {
    query.mockReturnValue(["first"]);

    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: number }) =>
        useFrozenQuery(QUERY, { now: 1 }, resetKey),
      { initialProps: { resetKey: 0 } },
    );

    expect(result.current).toEqual(["first"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");

    query.mockReturnValue(["stale-update"]);
    rerender({ resetKey: 0 });
    expect(result.current).toEqual(["first"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");
  });

  it("re-subscribes when resetKey changes", () => {
    const pageOne = ["page-one"];
    const pageTwo = ["page-two"];
    query.mockImplementation(({ generation }) =>
      generation === 0 ? pageOne : pageTwo,
    );

    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: number }) =>
        useFrozenQuery(QUERY, { now: 1, generation: resetKey }, resetKey),
      { initialProps: { resetKey: 0 } },
    );

    expect(result.current).toEqual(["page-one"]);

    rerender({ resetKey: 1 });
    expect(result.current).toEqual(["page-two"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");
  });

  it("does not subscribe when args are skip", () => {
    query.mockReturnValue(["should-not-use"]);

    const { result } = renderHook(() => useFrozenQuery(QUERY, "skip"));

    expect(result.current).toBeUndefined();
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");
    expect(query).not.toHaveBeenCalled();
  });

  it("re-subscribes once when the first gap lands on a different day", () => {
    const start = Date.UTC(2026, 9, 7, 16, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(start);
    query.mockReturnValue(["device-day"]);

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now });
    });
    expect(result.current).toEqual(["device-day"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");

    query.mockReturnValue(["checked-day"]);
    act(() => {
      setServerClockGap(-DAY_MS);
    });
    expect(result.current).toEqual(["checked-day"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");

    query.mockReturnValue(["reconnect"]);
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
    query.mockImplementation(({ now }) => ({ now }));

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now });
    });
    expect(result.current).toEqual({ now: start - DAY_MS });
    expect(getFrozenQueryClockReset()).toBe(1);
    unmount();
  });

  it("keeps the frozen queue when the first gap stays on the same day", () => {
    const start = Date.UTC(2026, 9, 7, 16, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(start);
    query.mockReturnValue(["first"]);

    const { result, unmount } = renderHook(() => {
      const now = useLiveNow();
      return useFrozenQuery(QUERY, { now });
    });
    query.mockReturnValue(["should-not-use"]);
    act(() => {
      setServerClockGap(50);
    });
    expect(result.current).toEqual(["first"]);
    expect(convexMock.lastQueryArgs(QUERY)).toBe("skip");
    unmount();
  });
});
