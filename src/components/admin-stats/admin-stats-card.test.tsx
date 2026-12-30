import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { AdminStatsPeriod } from "@/lib/admin-stats";
import { AdminStatsCard } from "./admin-stats-card";
import { ADMIN_STATS_CARDS } from "./admin-stats-cards";

function period(
  key: string,
  patch: Partial<AdminStatsPeriod> = {},
): AdminStatsPeriod {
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
    visitors: null,
    ...patch,
  };
}

function cardNamed(name: string) {
  const card = ADMIN_STATS_CARDS.find((item) => item.name === name);
  if (!card) throw new Error(`missing ${name}`);
  return card;
}

describe("AdminStatsCard", () => {
  it("shows – for visitors before launch and both numbers after", () => {
    const spec = cardNamed("Active users");
    const { rerender } = render(
      <AdminStatsCard
        spec={spec}
        grouping="week"
        periods={[period("2026-12-20", { activeUsers: 4, visitors: null })]}
        latestIndex={0}
      />,
    );
    expect(screen.getByText("–")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    rerender(
      <AdminStatsCard
        spec={spec}
        grouping="week"
        periods={[
          period("2026-12-20", { activeUsers: 4, visitors: null }),
          period("2026-12-27", { activeUsers: 9, visitors: 15 }),
        ]}
        latestIndex={1}
      />,
    );
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
  });

  it("draws a chart summary that names both counts", () => {
    render(
      <AdminStatsCard
        spec={cardNamed("Active users")}
        grouping="week"
        periods={[period("2026-12-27", { activeUsers: 9, visitors: 15 })]}
        latestIndex={0}
      />,
    );
    expect(
      screen.getByRole("img", {
        name: /Active users by week\. Latest week, Dec 27: 9 active users, 15 visitors\./,
      }),
    ).toBeInTheDocument();
  });
});
