import { renderHook, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useVerseLinkNavigation } from "@/hooks/use-verse-link-navigation";
import type { VerseRef } from "@/lib/verse-ref-utils";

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

  const john3: VerseRef = {
    book: "John",
    chapter: 3,
    startVerse: 1,
    endVerse: 1,
    scope: "chapter",
  };
  const jude: VerseRef = { ...john3, book: "Jude", chapter: 1 };
  const john3Verses: VerseRef = {
    book: "John",
    chapter: 3,
    startVerse: 16,
    endVerse: 18,
  };

  it.each<
    [
      name: string,
      current: { book: string; chapter: number } | undefined,
      ref: VerseRef,
      used: typeof openTab,
      expected: [id: string, label: string, search: object],
    ]
  >([
    [
      "a chapter link to this chapter stays in the tab",
      { book: "John", chapter: 3 },
      john3,
      navigateActiveTab,
      ["John-3", "John 3", {}],
    ],
    [
      "a chapter link to another chapter opens a tab",
      { book: "John", chapter: 2 },
      john3,
      openTab,
      ["John-3", "John 3", {}],
    ],
    [
      "a one-chapter book opens under its name",
      { book: "John", chapter: 3 },
      jude,
      openTab,
      ["Jude-1", "Jude", {}],
    ],
    [
      "a verse link in this chapter stays in the tab with verse focus",
      { book: "John", chapter: 3 },
      john3Verses,
      navigateActiveTab,
      ["John-3", "John 3", { startVerse: 16, endVerse: 18 }],
    ],
    [
      "a verse link to another chapter opens a tab with verse focus",
      { book: "John", chapter: 2 },
      john3Verses,
      openTab,
      ["John-3", "John 3", { startVerse: 16, endVerse: 18 }],
    ],
    [
      "a verse link with no current chapter opens a tab",
      undefined,
      john3Verses,
      openTab,
      ["John-3", "John 3", { startVerse: 16, endVerse: 18 }],
    ],
  ])("%s", (_name, current, ref, used, expected) => {
    const { result } = renderHook(() => useVerseLinkNavigation(current));

    act(() => result.current(ref));

    expect(used).toHaveBeenCalledExactlyOnceWith(...expected);
    const other = used === openTab ? navigateActiveTab : openTab;
    expect(other).not.toHaveBeenCalled();
  });
});
