import type { HTMLAttributes, ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { SearchWorkspace } from "./search-workspace";

const openTabMock = vi.fn();
const selectNoteMock = vi.fn();
const listCatalog = convexMock.query(api.tags.listCatalog);
const searchWorkspace = convexMock.query(api.notes.searchWorkspace);

vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      ...props
    }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) => (
      <div {...props}>{children}</div>
    ),
  },
}));

vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    openTab: openTabMock,
  }),
}));

vi.mock("@/components/tutorial/tutorial-context", () => ({
  useTutorial: () => ({
    isTourActive: () => false,
    isFocusModeTutorialComplete: true,
  }),
}));

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

vi.mock("./hooks/use-search-workspace-routing", () => ({
  useSearchWorkspaceRouting: () => ({
    query: "beloved",
    matchMode: "any",
    selectedTags: ["love"],
    selectedNoteId: undefined,
    normalizedQuery: "beloved",
    hasTextQuery: true,
    shouldSearch: true,
    updateQuery: vi.fn(),
    updateMatchMode: vi.fn(),
    toggleTag: vi.fn(),
    clearTags: vi.fn(),
    selectNote: selectNoteMock,
  }),
}));

vi.mock("./hooks/use-search-workspace-persistence", () => ({
  useSearchWorkspacePersistence: vi.fn(),
}));

vi.mock("@/hooks/use-esv-reference", () => ({
  useEsvReference: () => ({
    data: {
      verses: [
        { number: 16, text: "For God so loved the world" },
        { number: 17, text: "God did not send his Son into the world..." },
      ],
    },
    loading: false,
    error: null,
    query: "John 3:16-17",
  }),
}));

vi.mock("@/components/search/tag-filter-control", () => ({
  TagFilterControl: () => <div data-testid="tag-filter-control" />,
}));

describe("SearchWorkspace", () => {
  beforeEach(() => {
    openTabMock.mockReset();
    selectNoteMock.mockReset();
  });

  it("groups matching notes by reference and jumps to the referenced passage", () => {
    const john316 = { book: "John", chapter: 3, startVerse: 16, endVerse: 17 };
    listCatalog.mockReturnValue([
      { tag: "love", label: "love", source: "custom", lastUsedAt: 1 },
    ]);
    searchWorkspace.mockReturnValue([
      {
        noteId: "note-1" as Id<"notes">,
        content: "Beloved children of God",
        body: null,
        tags: ["love"],
        createdAt: 1,
        updatedAt: 1,
        verseRefs: [john316],
        primaryRef: john316,
      },
      {
        noteId: "note-2" as Id<"notes">,
        content: "Beloved and sent",
        body: null,
        tags: ["love"],
        createdAt: 2,
        updatedAt: 2,
        verseRefs: [john316],
        primaryRef: john316,
      },
    ]);

    render(<SearchWorkspace search={{ q: "beloved", mode: "any" }} />);

    expect(screen.getByText("Matching notes")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("John 3:16-17")).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) => element?.textContent === "Beloved children of God",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) => element?.textContent === "Beloved and sent",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /go to verse/i }));

    expect(openTabMock).toHaveBeenCalledWith("John-3", "John 3", {
      source: "search",
      startVerse: 16,
      endVerse: 17,
    });
  });

  it("keeps a whole-chapter note apart from notes on verse 1", () => {
    const verseOne = { book: "John", chapter: 3, startVerse: 1, endVerse: 1 };
    const refs = [verseOne, { ...verseOne, scope: "chapter" as const }];
    listCatalog.mockReturnValue([]);
    searchWorkspace.mockReturnValue(
      refs.map((ref, i) => ({
        noteId: `note-${i}` as Id<"notes">,
        content: "Beloved",
        body: null,
        tags: [],
        createdAt: 1,
        updatedAt: 1,
        verseRefs: [ref],
        primaryRef: ref,
      })),
    );

    render(<SearchWorkspace search={{ q: "beloved", mode: "any" }} />);

    expect(
      screen.getByRole("heading", { name: "John 3:1" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "John 3" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Go to chapter" }));
    expect(openTabMock).toHaveBeenCalledWith("John-3", "John 3", {
      source: "search",
    });
  });

  it("lists passages in Bible order", () => {
    const refs = [
      { book: "Acts", chapter: 2, startVerse: 1, endVerse: 1 },
      { book: "John", chapter: 10, startVerse: 1, endVerse: 1 },
      { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
      { book: "Genesis", chapter: 1, startVerse: 1, endVerse: 1 },
    ];
    listCatalog.mockReturnValue([]);
    searchWorkspace.mockReturnValue(
      refs.map((ref, i) => ({
        noteId: `note-${i}` as Id<"notes">,
        content: "Beloved",
        body: null,
        tags: [],
        createdAt: 1,
        updatedAt: 1,
        verseRefs: [ref],
        primaryRef: ref,
      })),
    );

    render(<SearchWorkspace search={{ q: "beloved", mode: "any" }} />);

    expect(
      screen
        .getAllByText(/^(Genesis|John|Acts) \d+:\d+$/)
        .map((heading) => heading.textContent),
    ).toEqual(["Genesis 1:1", "John 3:16", "John 10:1", "Acts 2:1"]);
  });

  it("selects a note when a result card is clicked", () => {
    listCatalog.mockReturnValue([]);
    searchWorkspace.mockReturnValue([
      {
        noteId: "note-9" as Id<"notes">,
        content: "Beloved example",
        body: null,
        tags: [],
        createdAt: 1,
        updatedAt: 1,
        verseRefs: [],
        // Null for a note with no verses, though the inferred type omits it.
        primaryRef: null as never,
      },
    ]);

    render(<SearchWorkspace search={{ q: "beloved", mode: "any" }} />);

    fireEvent.click(screen.getByRole("button", { name: /beloved example/i }));

    expect(selectNoteMock).toHaveBeenCalledWith("note-9");
  });
});
