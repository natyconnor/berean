import type { HTMLAttributes, ReactNode } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_STATS_CARDS } from "@/components/admin-stats/admin-stats-cards";
import { convexMock, LOADING } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import { AdminStatsPage } from "./admin-stats-page";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: ReactNode;
  } & HTMLAttributes<HTMLAnchorElement>) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      ...props
    }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) => (
      <div {...props}>{children}</div>
    ),
  },
  useReducedMotion: () => true,
}));

function period(
  key: string,
  values: Partial<{
    signups: number;
    notes: number;
    highlights: number;
    verseLinks: number;
    practiceTries: number;
    versesMemorized: number;
    versesMastered: number;
    passagesMemorized: number;
    passagesMastered: number;
    activeUsers: number;
    practiceUsers: number;
    visitors: number | null;
  }> = {},
) {
  return {
    key,
    signups: 0,
    notes: 0,
    highlights: 0,
    verseLinks: 0,
    practiceTries: 0,
    versesMemorized: 0,
    versesMastered: 0,
    passagesMemorized: 0,
    passagesMastered: 0,
    activeUsers: 0,
    practiceUsers: 0,
    visitors: null as number | null,
    ...values,
  };
}

const WEEK_STATS = {
  launchDay: "2026-12-01",
  grouping: "week" as const,
  latestIndex: 1,
  periods: [
    period("2026-12-20", {
      notes: 5,
      signups: 2,
      activeUsers: 3,
      visitors: null,
      practiceUsers: 1,
      practiceTries: 4,
      highlights: 2,
      verseLinks: 1,
      versesMemorized: 2,
      versesMastered: 1,
      passagesMemorized: 1,
      passagesMastered: 0,
    }),
    period("2026-12-27", {
      notes: 8,
      signups: 3,
      activeUsers: 9,
      visitors: 15,
      practiceUsers: 4,
      practiceTries: 11,
      highlights: 6,
      verseLinks: 3,
      versesMemorized: 5,
      versesMastered: 2,
      passagesMemorized: 2,
      passagesMastered: 1,
    }),
  ],
};

const getStats = convexMock.query(api.adminStats.get);

describe("AdminStatsPage", () => {
  beforeEach(() => {
    getStats.mockReturnValue(WEEK_STATS);
  });

  it("opens on Week with seven cards in order (A3)", () => {
    renderWithProviders(<AdminStatsPage />);
    expect(document.title).toBe("Admin stats · Berean");
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual(
      ADMIN_STATS_CARDS.map((card) => card.name),
    );
    expect(screen.getAllByText("Week of Dec 27").length).toBeGreaterThan(0);
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    const args = convexMock.lastQueryArgs(api.adminStats.get);
    expect(args).toMatchObject({ grouping: "week" });
    expect(typeof (args as { now: number }).now).toBe("number");
  });

  it("regroups every card when Day or Month is picked (A4)", async () => {
    const user = userEvent.setup();
    getStats.mockImplementation((args: { grouping: string }) => {
      if (args.grouping === "day") {
        return {
          ...WEEK_STATS,
          grouping: "day",
          latestIndex: 0,
          periods: [period("2026-12-29", { notes: 4, activeUsers: 2 })],
        };
      }
      if (args.grouping === "month") {
        return {
          ...WEEK_STATS,
          grouping: "month",
          latestIndex: 0,
          periods: [
            period("2026-12-01", { notes: 40, activeUsers: 12, visitors: 20 }),
          ],
        };
      }
      return WEEK_STATS;
    });
    renderWithProviders(<AdminStatsPage />);
    await user.click(screen.getByRole("button", { name: "Day" }));
    expect(screen.getAllByText("Dec 29").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Month" }));
    expect(screen.getAllByText("December 2026").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("shows named placeholders while loading (A6)", () => {
    getStats.mockReturnValue(LOADING);
    renderWithProviders(<AdminStatsPage />);
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const card of ADMIN_STATS_CARDS) {
      expect(screen.getByLabelText(`Loading ${card.name}`)).toBeInTheDocument();
    }
  });

  it("shows Couldn't load stats and reloads the cards on Try again (A6)", async () => {
    const user = userEvent.setup();
    const nows: number[] = [];
    getStats.mockImplementation((args: { now: number }) => {
      nows.push(args.now);
      throw new Error("offline");
    });
    renderWithProviders(<AdminStatsPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn't load stats.",
    );
    const firstNow = nows[0];
    getStats.mockImplementation((args: { now: number }) => {
      nows.push(args.now);
      return WEEK_STATS;
    });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(nows.at(-1)).not.toBe(firstNow);
    expect(
      screen.getByRole("heading", { name: "Active users" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load stats.")).toBeNull();
  });
});
