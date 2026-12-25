import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseYearInReviewSearch } from "@/lib/year-in-review/search";
import type { YearInReviewInput } from "@/lib/year-in-review/types";
import { convexMock } from "@/test/convex-mock";
import {
  emptyYearInput,
  heartsOnlyInput,
  mockYearQueries,
} from "@/test/year-in-review-live-queries";
import { api } from "../../../convex/_generated/api";
import { YearInReviewPage } from "./year-in-review-page";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const markOpened = convexMock.mutation(api.yearInReview.markOpened);
const recheckYear = convexMock.mutation(api.yearInReview.recheckYear);

const YEAR = 2026;

function renderPage(input: YearInReviewInput) {
  mockYearQueries(input);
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
    markOpened.mockResolvedValue(null);
    recheckYear.mockResolvedValue(null);
    convexMock.action(api.esv.getChaptersBatch).mockResolvedValue([]);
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
    cleanup();
    vi.useRealTimers();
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
    expect(markOpened).not.toHaveBeenCalled();
    // So a year emptied by deletes drops off the list.
    expect(recheckYear).toHaveBeenCalledWith({ year: YEAR });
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
    expect(markOpened).toHaveBeenCalledWith({ year: YEAR });
    expect(recheckYear).not.toHaveBeenCalled();
  });

  it("defaults a missing year to the active review year in early January", async () => {
    vi.setSystemTime(new Date(2027, 0, 8, 12));
    const rootRoute = createRootRoute();
    mockYearQueries(heartsOnlyInput(YEAR));
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/year-in-review",
          validateSearch: parseYearInReviewSearch,
          component: YearInReviewPage,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ["/year-in-review"] }),
    });
    render(<RouterProvider router={router} />);
    expect(
      await screen.findByRole("heading", { name: `Your ${YEAR} in the Word` }),
    ).toBeInTheDocument();
    expect(markOpened).toHaveBeenCalledWith({ year: YEAR });
  });

  it("does not mark opened in sample mode", async () => {
    const rootRoute = createRootRoute();
    const router = createRouter({
      routeTree: rootRoute.addChildren([
        createRoute({
          getParentRoute: () => rootRoute,
          path: "/year-in-review",
          validateSearch: parseYearInReviewSearch,
          component: YearInReviewPage,
        }),
      ]),
      history: createMemoryHistory({
        initialEntries: [`/year-in-review?year=${YEAR}&sample=1`],
      }),
    });
    render(<RouterProvider router={router} />);
    expect(
      await screen.findByRole("heading", { name: `Your ${YEAR} in the Word` }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Sample data, built in/)).toBeInTheDocument();
    // Any other query would fail the test too: none is set up here.
    expect(convexMock.lastQueryArgs(api.yearInReview.notes)).toBeUndefined();
    expect(markOpened).not.toHaveBeenCalled();
  });
});
