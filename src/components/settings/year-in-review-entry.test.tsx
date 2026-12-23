import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { YearInReviewEntry } from "./year-in-review-entry";

const { useAvailableYearsMock } = vi.hoisted(() => ({
  useAvailableYearsMock: vi.fn(),
}));

vi.mock("@/components/year-in-review/use-year-in-review-access", () => ({
  useAvailableYears: () => useAvailableYearsMock() as unknown,
}));

async function renderEntry() {
  const router = createRouter({
    routeTree: createRootRoute({ component: YearInReviewEntry }),
    history: createMemoryHistory({ initialEntries: ["/settings"] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
}

describe("YearInReviewEntry", () => {
  afterEach(() => {
    useAvailableYearsMock.mockReset();
  });

  it("isn't shown while years are still loading", async () => {
    useAvailableYearsMock.mockReturnValue(undefined);
    await renderEntry();
    expect(
      screen.queryByRole("heading", { name: "Year in Review" }),
    ).not.toBeInTheDocument();
  });

  it("isn't shown when there are no eligible years", async () => {
    useAvailableYearsMock.mockReturnValue([]);
    await renderEntry();
    expect(
      screen.queryByRole("heading", { name: "Year in Review" }),
    ).not.toBeInTheDocument();
  });

  it("lists eligible years newest first with recap links", async () => {
    useAvailableYearsMock.mockReturnValue([2026, 2025]);
    await renderEntry();
    expect(
      screen.getByRole("heading", { name: "Year in Review" }),
    ).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Your 2026 in the Word",
      "Your 2025 in the Word",
    ]);
    expect(links[0]).toHaveAttribute("href", "/year-in-review?year=2026");
    expect(links[1]).toHaveAttribute("href", "/year-in-review?year=2025");
    expect(screen.queryByText(/Preview/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: "Year in review" }),
    ).not.toBeInTheDocument();
  });
});
