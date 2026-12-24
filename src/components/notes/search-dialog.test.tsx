import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { SearchDialog } from "./search-dialog";
import { api } from "../../../convex/_generated/api";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({ openTab: vi.fn() }),
}));

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

async function openSearchDialog() {
  const user = userEvent.setup();
  renderWithProviders(<SearchDialog />);
  await user.click(screen.getByRole("button", { name: /Search notes/ }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  return user;
}

describe("SearchDialog on browser Back and Forward", () => {
  beforeEach(() => {
    convexMock.query(api.tags.listCatalog).mockReturnValue([]);
    convexMock.query(api.notes.searchWorkspace).mockReturnValue([]);
    convexMock
      .mutation(api.tags.backfillCatalogFromNotes)
      .mockResolvedValue({ notesScanned: 0, uniqueTagsSynced: 0 });
  });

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
