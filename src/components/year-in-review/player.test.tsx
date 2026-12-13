import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { YearInReviewPlayer } from "./player";

const input = buildSampleInput("full", 2026);
/** Before Bible text loads: cards that quote it aren't in the deck yet. */
const withoutText = buildYearInReview({ ...input, texts: new Map() });
const withText = buildYearInReview(input);

const shownCard = () =>
  document.querySelector(".card")?.getAttribute("data-card");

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
});

describe("YearInReviewPlayer deep links", () => {
  it("opens a linked card once it joins the deck", () => {
    expect(withoutText.cards.find((c) => c.id === "page")?.shown).toBe(false);
    const { rerender } = render(
      <YearInReviewPlayer model={withoutText} initialCard="page" />,
    );
    expect(shownCard()).toBe("open");
    rerender(<YearInReviewPlayer model={withText} initialCard="page" />);
    expect(shownCard()).toBe("page");
  });

  it("doesn't pull the person back once they've moved on", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <YearInReviewPlayer model={withoutText} initialCard="page" />,
    );
    await user.click(screen.getByRole("button", { name: "Next card" }));
    const moved = shownCard();
    expect(moved).not.toBe("open");
    rerender(<YearInReviewPlayer model={withText} initialCard="page" />);
    expect(shownCard()).toBe(moved);
  });
});

describe("YearInReviewPlayer for an empty year", () => {
  it("shows one warm card with a way back to Settings", async () => {
    // Everything happened in 2027; look back at 2026.
    const empty = buildYearInReview({
      ...buildSampleInput("full", 2027),
      year: 2026,
      now: Date.UTC(2026, 11, 10),
    });
    const rootRoute = createRootRoute({
      component: () => <YearInReviewPlayer model={empty} />,
    });
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ["/year-in-review"] }),
    });
    render(<RouterProvider router={router} />);
    expect(
      await screen.findByRole("heading", {
        name: "Nothing to look back on yet",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Settings" }),
    ).toHaveAttribute("href", "/settings");
  });
});
