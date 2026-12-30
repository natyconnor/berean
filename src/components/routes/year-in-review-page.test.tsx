import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseYearInReviewSearch } from "@/lib/year-in-review/search";
import type { YearInReviewInput } from "@/lib/year-in-review/types";
import { convexMock, LOADING } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";
import {
  emptyYearInput,
  mockYearQueries,
  threeSlideInput,
  twoSlideInput,
} from "@/test/year-in-review-live-queries";
import { api } from "../../../convex/_generated/api";
import { YearInReviewPage } from "./year-in-review-page";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const markOpened = convexMock.mutation(api.yearInReview.markOpened);
const recheckYear = convexMock.mutation(api.yearInReview.recheckYear);

const YEAR = 2026;

function renderAt({
  path,
  input,
  entries,
}: {
  path?: string;
  input?: YearInReviewInput;
  entries?: string[];
} = {}) {
  if (input) mockYearQueries(input);
  const rootRoute = createRootRoute();
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: "/",
        component: () => <h1>Home</h1>,
      }),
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
      initialEntries: entries ?? [path ?? `/year-in-review?year=${YEAR}`],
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
    const router = renderAt({ input: emptyYearInput(YEAR) });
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

  it("quietly sends a direct link to a two-slide year back to Settings", async () => {
    const router = renderAt({ input: twoSlideInput(YEAR) });
    expect(
      await screen.findByRole("heading", { name: "Settings" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings");
    expect(document.querySelector(".card")).toBeNull();
    expect(markOpened).not.toHaveBeenCalled();
    expect(recheckYear).toHaveBeenCalledWith({ year: YEAR });
  });

  it("names the year on the opening slide, not in an outer heading", async () => {
    renderAt({ input: threeSlideInput(YEAR) });
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    expect(document.querySelector(".yr")).toHaveTextContent(String(YEAR));
    expect(
      screen.getByRole("heading", { name: "Your year in the Word" }),
    ).toBeInTheDocument();
    expect(document.querySelector("header.top")).toBeNull();
    expect(document.querySelector(".esv-notice")).toBeNull();
  });

  it("shows the deck for a year with three qualifying slides", async () => {
    const router = renderAt({ input: threeSlideInput(YEAR) });
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    expect(router.state.location.pathname).toBe("/year-in-review");
    expect(markOpened).toHaveBeenCalledWith({ year: YEAR });
    expect(recheckYear).not.toHaveBeenCalled();
  });

  it("keeps a three-slide year open when Bible text has not loaded", async () => {
    const router = renderAt({ input: threeSlideInput(YEAR) });
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    expect(convexMock.action(api.esv.getChaptersBatch)).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/year-in-review");
    expect(
      screen.queryByRole("heading", { name: "Settings" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector(".card")).not.toBeNull();
    expect(recheckYear).not.toHaveBeenCalled();
  });

  it("marks the year opened once, though verse text rebuilds it", async () => {
    sessionStorage.clear();
    markOpened.mockRejectedValue(new Error("Server Error"));
    const getChaptersBatch = convexMock.action(api.esv.getChaptersBatch);
    getChaptersBatch.mockImplementation(({ book, chapters }) =>
      Promise.resolve(
        chapters.map((chapter) => ({
          chapter,
          data: esvChapter(`${book} ${chapter}`, ["In the beginning"]),
        })),
      ),
    );
    renderAt({ input: threeSlideInput(YEAR) });
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    await waitFor(() => expect(getChaptersBatch).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(markOpened).toHaveBeenCalledTimes(1);
  });

  it("defaults a missing year to the active review year in early January", async () => {
    vi.setSystemTime(new Date(2027, 0, 8, 12));
    renderAt({
      path: "/year-in-review",
      input: threeSlideInput(YEAR),
    });
    expect(
      await screen.findByRole("heading", { name: "Your year in the Word" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".yr")).toHaveTextContent(String(YEAR));
    expect(markOpened).toHaveBeenCalledWith({ year: YEAR });
  });

  it("shows × while loading and Esc goes home when there is no history", async () => {
    convexMock.query(api.yearInReview.notes).mockReturnValue(LOADING);
    convexMock.query(api.yearInReview.links).mockReturnValue(LOADING);
    convexMock.query(api.yearInReview.highlights).mockReturnValue(LOADING);
    convexMock.query(api.yearInReview.memory).mockReturnValue(LOADING);
    const router = renderAt();
    expect(await screen.findByText("Loading your year…")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close Year in Review" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      await screen.findByRole("heading", { name: "Home" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("goes back through history from × when there is some", async () => {
    const user = userEvent.setup();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderAt({
      input: threeSlideInput(YEAR),
      entries: ["/settings", `/year-in-review?year=${YEAR}`],
    });
    await waitFor(() => expect(document.querySelector(".card")).not.toBeNull());
    await user.click(
      screen.getByRole("button", { name: "Close Year in Review" }),
    );
    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
  });
});

describe("YearInReviewPage, sample", () => {
  beforeEach(() => {
    markOpened.mockResolvedValue(null);
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });
  afterEach(cleanup);

  it("does not mark opened and switches profiles with replace", async () => {
    const user = userEvent.setup();
    const router = renderAt({
      path: `/year-in-review?year=${YEAR}&sample=1`,
    });
    expect(
      await screen.findByRole("heading", { name: "Your year in the Word" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Sample data, built in/)).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Sample profile" });
    expect(nav.closest(".host")).toBeNull();
    expect(nav.closest(".frame")).not.toBeNull();
    expect(router.history.length).toBe(1);
    await user.click(screen.getByRole("link", { name: "Notes only" }));
    expect(router.state.location.search).toMatchObject({
      sample: 1,
      profile: "notes",
    });
    expect(router.history.length).toBe(1);
    expect(convexMock.lastQueryArgs(api.yearInReview.notes)).toBeUndefined();
    expect(markOpened).not.toHaveBeenCalled();
  });

  it("puts the ESV line only on the last slide", async () => {
    renderAt({
      path: `/year-in-review?year=${YEAR}&sample=1`,
    });
    expect(
      await screen.findByRole("heading", { name: "Your year in the Word" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".esv-notice")).toBeNull();
    cleanup();
    renderAt({
      path: `/year-in-review?year=${YEAR}&sample=1&card=end`,
    });
    expect(
      await screen.findByRole("button", { name: "Replay" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".esv-notice")).toHaveTextContent(
      /ESV® Bible/,
    );
    expect(screen.queryByRole("link", { name: /ESV/ })).not.toBeInTheDocument();
  });

  it("ignores Esc while typing in a textarea", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderAt({
      path: `/year-in-review?year=${YEAR}&sample=1&card=recite`,
    });
    const box = await screen.findByRole("textbox");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(back).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Close Year in Review" }),
    ).toBeInTheDocument();
    back.mockRestore();
  });
});
