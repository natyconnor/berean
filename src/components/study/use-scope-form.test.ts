import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useScopeForm } from "./use-scope-form";

describe("useScopeForm", () => {
  it("clears a book's chapter range when it is deselected", () => {
    const { result } = renderHook(() => useScopeForm());

    act(() => {
      result.current.onToggleBook("Genesis");
      result.current.onSetChapterRange("Genesis", { start: 1, end: 1 });
    });
    expect(result.current.scope.chapterRanges).toEqual([
      { book: "Genesis", startChapter: 1, endChapter: 1 },
    ]);

    act(() => {
      result.current.onToggleBook("Genesis");
    });
    expect(result.current.selectedBooks).toEqual([]);
    expect(result.current.chapterRanges.has("Genesis")).toBe(false);

    act(() => {
      result.current.onToggleBook("Genesis");
    });
    expect(result.current.chapterRanges.has("Genesis")).toBe(false);
  });

  it("applies presets as whole books with no chapter ranges", () => {
    const { result } = renderHook(() => useScopeForm());

    act(() => {
      result.current.onSelectPreset(["Genesis", "Exodus"]);
    });

    expect(result.current.selectedBooks).toEqual(["Genesis", "Exodus"]);
    expect(result.current.scope.chapterRanges).toEqual([]);
  });
});
