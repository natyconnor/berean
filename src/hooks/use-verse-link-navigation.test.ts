import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useVerseLinkNavigation } from "@/hooks/use-verse-link-navigation";

const openTab = vi.fn();
const navigateActiveTab = vi.fn();

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    openTab,
    navigateActiveTab,
  }),
}));

describe("useVerseLinkNavigation", () => {
  beforeEach(() => {
    openTab.mockReset();
    navigateActiveTab.mockReset();
  });

  it("navigates chapter links without verse focus in the same chapter", () => {
    const { result } = renderHook(() =>
      useVerseLinkNavigation({ book: "John", chapter: 3 }),
    );

    act(() => {
      result.current({
        book: "John",
        chapter: 3,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      });
    });

    expect(navigateActiveTab).toHaveBeenCalledWith("John-3", "John 3", {});
    expect(openTab).not.toHaveBeenCalled();
  });

  it("opens a new tab for chapter links without verse focus", () => {
    const { result } = renderHook(() =>
      useVerseLinkNavigation({ book: "John", chapter: 2 }),
    );

    act(() => {
      result.current({
        book: "John",
        chapter: 3,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      });
    });

    expect(openTab).toHaveBeenCalledWith("John-3", "John 3", {});
  });

  it("opens a one-chapter book tab with the book name and the chapter slug", () => {
    const { result } = renderHook(() =>
      useVerseLinkNavigation({ book: "John", chapter: 3 }),
    );

    act(() => {
      result.current({
        book: "Jude",
        chapter: 1,
        startVerse: 1,
        endVerse: 1,
        scope: "chapter",
      });
    });

    expect(openTab).toHaveBeenCalledWith("Jude-1", "Jude", {});
  });

  it("navigates active tab with verse focus params for a verse link in the same chapter", () => {
    const { result } = renderHook(() =>
      useVerseLinkNavigation({ book: "John", chapter: 3 }),
    );

    act(() => {
      result.current({
        book: "John",
        chapter: 3,
        startVerse: 16,
        endVerse: 18,
      });
    });

    expect(navigateActiveTab).toHaveBeenCalledWith("John-3", "John 3", {
      startVerse: 16,
      endVerse: 18,
    });
    expect(openTab).not.toHaveBeenCalled();
  });

  it("opens a new tab with verse focus params for another chapter or when currentChapter is omitted", () => {
    const { result: fromOther } = renderHook(() =>
      useVerseLinkNavigation({ book: "John", chapter: 2 }),
    );
    act(() => {
      fromOther.current({
        book: "Romans",
        chapter: 8,
        startVerse: 28,
        endVerse: 28,
      });
    });
    expect(openTab).toHaveBeenLastCalledWith("Romans-8", "Romans 8", {
      startVerse: 28,
      endVerse: 28,
    });

    const { result: noCurrent } = renderHook(() => useVerseLinkNavigation());
    act(() => {
      noCurrent.current({
        book: "John",
        chapter: 3,
        startVerse: 16,
        endVerse: 16,
      });
    });
    expect(openTab).toHaveBeenLastCalledWith("John-3", "John 3", {
      startVerse: 16,
      endVerse: 16,
    });
    expect(navigateActiveTab).not.toHaveBeenCalled();
  });
});
