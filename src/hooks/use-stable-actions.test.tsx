import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useStableActions } from "./use-stable-actions";

describe("useStableActions", () => {
  it("returns the same object and functions on every render", () => {
    const { result, rerender } = renderHook(() =>
      useStableActions({ open: () => {}, close: () => {} }),
    );
    const first = result.current;
    const { open, close } = first;

    rerender();

    expect(result.current).toBe(first);
    expect(result.current.open).toBe(open);
    expect(result.current.close).toBe(close);
  });

  it("calls the latest callback, passing arguments and the result through", async () => {
    const { result, rerender } = renderHook(
      ({ label }) =>
        useStableActions({
          save: (verse: number) => Promise.resolve(`${label} ${verse}`),
        }),
      { initialProps: { label: "first" } },
    );
    // Taken before the re-render, as a child that skipped it would hold.
    const { save } = result.current;

    rerender({ label: "second" });

    await expect(save(16)).resolves.toBe("second 16");
  });
});
