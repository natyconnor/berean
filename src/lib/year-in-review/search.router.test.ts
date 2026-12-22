import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { parseYearInReviewSearch } from "./search";

/** What the page reads from `useSearch` after the router validates the URL. */
function pageSearch(href: string) {
  const rootRoute = createRootRoute();
  const route = createRoute({
    getParentRoute: () => rootRoute,
    path: "/year-in-review",
    validateSearch: parseYearInReviewSearch,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [href] }),
  });
  return router.matchRoutes(router.state.location).at(-1)?.search as Record<
    string,
    unknown
  >;
}

describe("year in review search, as the page sees it", () => {
  it("drops a bad year, so the page can fall back to the season default", () => {
    const search = pageSearch("/year-in-review?year=abc&card=heart");
    expect(search.year).toBeUndefined();
    expect(search.card).toBe("heart");
  });

  it("keeps a good year", () => {
    expect(pageSearch("/year-in-review?year=2025").year).toBe(2025);
  });
});
