import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { YirInput } from "@/lib/year-in-review/types";
import {
  emptyYearInput,
  heartsOnlyInput,
  yirQueryResult,
} from "@/test/yir-live-queries";
import { YearInReviewEntry } from "./year-in-review-entry";

const { useQueryMock } = vi.hoisted(() => ({ useQueryMock: vi.fn() }));

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: (name: unknown) => useQueryMock(name) as unknown,
}));
vi.mock("convex/react", () => ({ useAction: () => vi.fn() }));
vi.mock("../../../convex/_generated/api", async () => ({
  api: (await import("@/test/yir-live-queries")).YIR_QUERY_API,
}));
vi.mock("@/lib/feature-flags", () => ({ useFeatureFlag: () => true }));

const YEAR = 2026;

function serve(input: YirInput | null) {
  useQueryMock.mockImplementation((name: unknown) =>
    input ? yirQueryResult(input, name) : undefined,
  );
}

async function renderEntry() {
  const router = createRouter({
    routeTree: createRootRoute({ component: YearInReviewEntry }),
    history: createMemoryHistory({ initialEntries: ["/settings"] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
}

const ENTRY = { name: `Your ${YEAR} in the Word` };

describe("YearInReviewEntry", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(YEAR, 11, 13));
  });
  afterEach(() => {
    vi.useRealTimers();
    useQueryMock.mockReset();
  });

  it("isn't shown for a year with no activity", async () => {
    serve(emptyYearInput(YEAR));
    await renderEntry();
    expect(screen.queryByRole("heading", ENTRY)).not.toBeInTheDocument();
  });

  it("isn't shown while the year is still loading", async () => {
    serve(null);
    await renderEntry();
    expect(screen.queryByRole("heading", ENTRY)).not.toBeInTheDocument();
  });

  it("is shown for a year with only hearts", async () => {
    serve(heartsOnlyInput(YEAR));
    await renderEntry();
    expect(await screen.findByRole("heading", ENTRY)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute(
      "href",
      `/year-in-review?year=${YEAR}`,
    );
    expect(
      screen.getByText(
        "Look back at this year’s notes, highlights and Memory practice.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Preview/)).not.toBeInTheDocument();
  });
});
