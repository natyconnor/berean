import { fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";

import { usePassageScrollRestoration } from "./use-passage-scroll-restoration";

/** Like the reader: a new instance per chapter, and no viewport until loaded. */
function Chapter({ chapter, hasData }: { chapter: number; hasData: boolean }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { isScrolled } = usePassageScrollRestoration({
    book: "John",
    chapter,
    focusRequestKey: null,
    focusLayoutKey: null,
    hasData,
    containerRef,
    viewportRef,
  });
  if (!hasData) return <p>Loading</p>;
  return (
    <div ref={viewportRef} data-testid="viewport" data-scrolled={isScrolled} />
  );
}

function scrollViewportTo(top: number) {
  const viewport = screen.getByTestId("viewport");
  viewport.scrollTop = top;
  fireEvent.scroll(viewport);
}

describe("usePassageScrollRestoration", () => {
  it("notices scrolling in a chapter that had to load first", () => {
    const { rerender } = render(<Chapter chapter={1} hasData={false} />);
    rerender(<Chapter chapter={1} hasData />);

    scrollViewportTo(40);

    expect(screen.getByTestId("viewport")).toHaveAttribute(
      "data-scrolled",
      "true",
    );
  });

  it("returns to where a chapter was left", async () => {
    const { rerender } = render(<Chapter key={2} chapter={2} hasData />);
    scrollViewportTo(320);

    rerender(<Chapter key={3} chapter={3} hasData />);
    expect(screen.getByTestId("viewport").scrollTop).toBe(0);

    rerender(<Chapter key={2} chapter={2} hasData={false} />);
    rerender(<Chapter key={2} chapter={2} hasData />);
    const viewport = await screen.findByTestId("viewport");
    expect(viewport.scrollTop).toBe(320);
    await expect
      .poll(() => viewport.getAttribute("data-scrolled"))
      .toBe("true");
  });
});
