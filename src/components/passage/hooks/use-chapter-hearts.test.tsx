import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useChapterHearts, type SavedSpan } from "./use-chapter-hearts";

vi.mock("@/hooks/use-live-now", () => ({ useLiveNow: () => 0 }));
vi.mock("@/components/memory/memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: vi.fn() }),
}));

const NO_VERSES: ReadonlySet<number> = new Set();

describe("useChapterHearts", () => {
  it("stops lighting a hovered range once it is unhearted", () => {
    const hearts: SavedSpan[] = [{ startVerse: 3, endVerse: 5 }];
    const { result, rerender } = renderHook(
      ({ saved }: { saved: SavedSpan[] }) =>
        useChapterHearts({
          book: "John",
          chapter: 3,
          items: [],
          savedVersesForChapter: saved,
          onToggleSaved: vi.fn(),
          selectedVerses: NO_VERSES,
          isPassageSelection: false,
          onClearSelection: vi.fn(),
          suppressed: false,
        }),
      { initialProps: { saved: hearts } },
    );
    act(() => result.current.handleSavedPassageHoverEnter(3, 5));
    expect(result.current.hoveredSavedPassage).toEqual({
      startVerse: 3,
      endVerse: 5,
    });

    // The pill goes away under the pointer, so no mouseleave follows.
    rerender({ saved: [] });

    expect(result.current.hoveredSavedPassage).toBeNull();
  });
});
