import { memo } from "react";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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

  it("doesn't re-render a memo child, which still sees the latest state", () => {
    const childRendered = vi.fn();
    const report = vi.fn<(count: number) => void>();
    const Child = memo(function Child({
      actions,
    }: {
      actions: { report: () => void };
    }) {
      childRendered();
      return <button onClick={actions.report}>Report</button>;
    });
    function Parent({ count }: { count: number }) {
      return (
        <Child actions={useStableActions({ report: () => report(count) })} />
      );
    }

    const { rerender } = render(<Parent count={1} />);
    rerender(<Parent count={2} />);
    fireEvent.click(screen.getByRole("button", { name: "Report" }));

    expect(childRendered).toHaveBeenCalledTimes(1);
    expect(report.mock.calls).toEqual([[2]]);
  });
});
