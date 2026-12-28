import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { SearchDialog } from "./search-dialog";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

const openTab = vi.fn();
vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({ openTab }),
}));

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

async function openSearchDialog() {
  const user = userEvent.setup();
  renderWithProviders(<SearchDialog />);
  await user.keyboard("{Meta>}k{/Meta}");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  return user;
}

beforeEach(() => {
  convexMock.query(api.tags.listCatalog).mockReturnValue([]);
  convexMock.query(api.notes.searchWorkspace).mockReturnValue([]);
  convexMock
    .mutation(api.tags.backfillCatalogFromNotes)
    .mockResolvedValue({ notesScanned: 0, uniqueTagsSynced: 0 });
});

it("opens a whole-chapter note at the chapter, not at verse 1", async () => {
  const chapterRef = {
    book: "John",
    chapter: 3,
    startVerse: 1,
    endVerse: 1,
    scope: "chapter" as const,
  };
  convexMock.query(api.notes.searchWorkspace).mockReturnValue([
    {
      noteId: "note-1" as Id<"notes">,
      content: "Born again",
      body: null,
      tags: [],
      createdAt: 1,
      updatedAt: 1,
      verseRefs: [chapterRef],
      primaryRef: chapterRef,
    },
  ]);
  const user = await openSearchDialog();
  await user.type(screen.getByPlaceholderText("Search notes…"), "xyz");
  await user.click(screen.getByRole("button", { name: "Born again" }));

  expect(openTab).toHaveBeenCalledWith("John-3", "John 3", {
    source: "search",
  });
});

describe("SearchDialog on browser Back and Forward", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("closes on popstate", async () => {
    await openSearchDialog();

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("stays open on in-app pushState navigation", async () => {
    await openSearchDialog();

    act(() => {
      window.history.pushState(null, "", "/search");
    });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
