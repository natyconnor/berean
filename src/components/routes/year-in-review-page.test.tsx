import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseYearInReviewSearch } from "@/lib/year-in-review/search";
import type { YirInput } from "@/lib/year-in-review/types";
import {
  emptyYearInput,
  heartsOnlyInput,
  yirQueryResult,
} from "@/test/yir-live-queries";
import { YearInReviewPage } from "./year-in-review-page";

const { useQueryMock } = vi.hoisted(() => ({ useQueryMock: vi.fn() }));

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: (name: unknown) => useQueryMock(name) as unknown,
}));
vi.mock("convex/react", () => ({
  useAction: () => () => Promise.resolve([]),
}));
vi.mock("../../../convex/_generated/api", async () => ({
  api: (await import("@/test/yir-live-queries")).YIR_QUERY_API,
}));

const YEAR = 2026;

function renderPage(input: YirInput) {
  useQueryMock.mockImplementation((name: unknown) =>
    yirQueryResult(input, name),
  );
  const rootRoute = createRootRoute();
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/year-in-review",
        validateSearch: parseYearInReviewSearch,
        component: YearInReviewPage,
      }),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/settings",
        component: () => <h1>Settings</h1>,
      }),
    ]),
    history: createMemoryHistory({
      initialEntries: [`/year-in-review?year=${YEAR}`],
    }),
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe("YearInReviewPage, live", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(YEAR, 11, 13));
  });
  afterEach(() => {
    vi.useRealTimers();
    useQueryMock.mockReset();
  });

  it("quietly sends a direct link to an empty year back to Settings", async () => {
    const router = renderPage(emptyYearInput(YEAR));
    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings");
    // Replaced, so Back doesn't return to the empty recap.
    expect(router.history.length).toBe(1);
    expect(document.querySelector(".card")).toBeNull();
  });

  it("does not call the page a preview", async () => {
    renderPage(heartsOnlyInput(YEAR));
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    expect(screen.queryByText(/preview/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `Your ${YEAR} in the Word` }),
    ).toBeInTheDocument();
  });

  it("shows the deck for a year with only hearts", async () => {
    const router = renderPage(heartsOnlyInput(YEAR));
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    expect(router.state.location.pathname).toBe("/year-in-review");
  });
});
