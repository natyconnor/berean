import { useRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DragOpenNotes } from "./drag-open-notes";

const ROW_HEIGHT = 100;
const VERSES = [1, 2, 3, 4, 5, 6];

/**
 * Verse rows stacked 100px apart (verse v spans (v-1)*100 to v*100), 800px
 * wide, with the note column on the right from 500 to 800.
 */
function rowRect(this: Element): DOMRect {
  const verse = Number(
    this.getAttribute("data-verse-number") ??
      this.getAttribute("data-verse-row") ??
      this.closest("[data-verse-row]")?.getAttribute("data-verse-row"),
  );
  const top = verse > 0 ? (verse - 1) * ROW_HEIGHT : 0;
  const height = verse > 0 ? ROW_HEIGHT : 10_000;
  const left = this.hasAttribute("data-notes-column") ? 500 : 0;
  return {
    top,
    bottom: top + height,
    left,
    right: 800,
    width: 800 - left,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

function Harness({
  enabled = true,
  onOpenSpan,
  onBubbleClick,
}: {
  enabled?: boolean;
  onOpenSpan: (fromVerse: number, toVerse: number) => void;
  onBubbleClick: (verse: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={viewportRef}>
      <div ref={containerRef}>
        {VERSES.map((verse) => (
          <div key={verse} data-verse-row={verse}>
            <span data-verse-number={verse}>Verse {verse}</span>
            <div data-notes-column="">
              <button
                type="button"
                data-note-trigger
                onClick={() => onBubbleClick(verse)}
              >
                Note {verse}
              </button>
            </div>
          </div>
        ))}
      </div>
      <DragOpenNotes
        containerRef={containerRef}
        viewportRef={viewportRef}
        enabled={enabled}
        onOpenSpan={onOpenSpan}
      />
    </div>
  );
}

function renderHarness(enabled = true) {
  const onOpenSpan = vi.fn();
  const onBubbleClick = vi.fn();
  render(
    <Harness
      enabled={enabled}
      onOpenSpan={onOpenSpan}
      onBubbleClick={onBubbleClick}
    />,
  );
  return { onOpenSpan, onBubbleClick };
}

const bubble = (verse: number) =>
  screen.getByRole("button", { name: `Note ${verse}` });

describe("DragOpenNotes", () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      rowRect,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("opens every group between the bubble pressed and the row released on", () => {
    const { onOpenSpan, onBubbleClick } = renderHarness();

    fireEvent.mouseDown(bubble(2), { button: 0, clientY: 150 });
    fireEvent.mouseMove(document, { clientY: 450 });
    // Over the note column only, not the verse text.
    expect(screen.getByTestId("drag-open-notes-band")).toHaveStyle({
      top: "100px",
      height: "400px",
      left: "500px",
    });

    fireEvent.mouseUp(document);
    expect(onOpenSpan).toHaveBeenCalledWith(2, 5);
    expect(screen.queryByTestId("drag-open-notes-band")).toBeNull();

    // The click that ends the drag doesn't also open or close anything.
    fireEvent.click(bubble(5));
    expect(onBubbleClick).not.toHaveBeenCalled();
  });

  it("leaves a press that stays on its own row as a plain click", () => {
    const { onOpenSpan, onBubbleClick } = renderHarness();

    fireEvent.mouseDown(bubble(3), { button: 0, clientY: 250 });
    fireEvent.mouseMove(document, { clientY: 290 });
    fireEvent.mouseUp(document);
    fireEvent.click(bubble(3));

    expect(onOpenSpan).not.toHaveBeenCalled();
    expect(onBubbleClick).toHaveBeenCalledWith(3);
  });

  it("shift-click opens every group from the last bubble opened", () => {
    const { onOpenSpan, onBubbleClick } = renderHarness();

    fireEvent.click(bubble(2));
    fireEvent.click(bubble(6), { shiftKey: true });

    expect(onOpenSpan).toHaveBeenCalledWith(2, 6);
    expect(onBubbleClick).toHaveBeenCalledTimes(1);
  });

  it("does nothing while turned off", () => {
    const { onOpenSpan } = renderHarness(false);

    fireEvent.mouseDown(bubble(1), { button: 0, clientY: 50 });
    fireEvent.mouseMove(document, { clientY: 450 });
    fireEvent.mouseUp(document);
    fireEvent.click(bubble(1));
    fireEvent.click(bubble(4), { shiftKey: true });

    expect(onOpenSpan).not.toHaveBeenCalled();
  });
});
