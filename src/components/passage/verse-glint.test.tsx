import { createRef, type MouseEvent } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VerseGlint, type VerseGlintHandle } from "./verse-glint";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setUp(props: { enabled?: boolean; isExpanded?: boolean } = {}) {
  const ref = createRef<VerseGlintHandle>();
  const glint = (next: typeof props) => (
    <VerseGlint
      ref={ref}
      enabled={next.enabled ?? true}
      isExpanded={next.isExpanded ?? false}
    />
  );
  const { container, rerender } = render(glint(props));
  const light = container.firstElementChild as HTMLElement;
  return {
    light,
    parts: () => [...light.children] as HTMLElement[],
    update: (next: typeof props) => rerender(glint(next)),
    enter: () => act(() => ref.current!.enter()),
    leave: () => act(() => ref.current!.leave()),
    /** The pointer at (x, y) in a row whose corner is at (100, 50). */
    move: (x: number, y: number) =>
      act(() =>
        ref.current!.move({
          clientX: 100 + x,
          clientY: 50 + y,
          currentTarget: {
            getBoundingClientRect: () => new DOMRect(100, 50, 600, 40),
          },
        } as unknown as MouseEvent<HTMLElement>),
      ),
  };
}

describe("VerseGlint", () => {
  it("lights up where the pointer is in the row, and goes out on leave", () => {
    const { light, parts, enter, move, leave } = setUp();
    expect(parts()[0]).toHaveStyle({ opacity: "0" });

    enter();
    move(30, 12);
    expect(light.style.getPropertyValue("--glint-x")).toBe("30px");
    expect(light.style.getPropertyValue("--glint-y")).toBe("12px");
    expect(parts()[0]).toHaveStyle({ opacity: "1" });
    expect(parts()[2].style.getPropertyValue("--specular-x")).toBe(
      "var(--glint-x)",
    );

    leave();
    expect(parts()[0]).toHaveStyle({ opacity: "0" });
    expect(parts()[2].style.getPropertyValue("--specular-x")).toBe("");
  });

  it("warms only after the pointer stays on the row", () => {
    const { parts, enter, move, leave } = setUp();
    enter();
    move(30, 12);
    act(() => void vi.advanceTimersByTime(700));
    expect(parts()[1]).toHaveStyle({ opacity: "0" });
    act(() => void vi.advanceTimersByTime(100));
    expect(parts()[1]).toHaveStyle({ opacity: "1" });

    leave();
    expect(parts()[1]).toHaveStyle({ opacity: "0" });

    enter();
    leave();
    act(() => void vi.advanceTimersByTime(2000));
    expect(parts()[1]).toHaveStyle({ opacity: "0" });
  });

  it("shows only the plain edge highlight while the row has another color", () => {
    const { light, parts, enter, move } = setUp({ enabled: false });
    enter();
    move(30, 12);
    expect(light.style.getPropertyValue("--glint-x")).toBe("");
    expect(parts()).toHaveLength(1);
    expect(parts()[0]).toHaveClass("cl-verse-specular-strip");
  });

  it("drops the edge highlight on an open verse", () => {
    const { parts, update } = setUp();
    expect(parts()).toHaveLength(3);
    update({ isExpanded: true });
    expect(parts()).toHaveLength(2);
  });
});
