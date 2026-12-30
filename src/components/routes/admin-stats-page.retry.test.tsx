import type { HTMLAttributes, ReactNode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConvexProvider, type ConvexReactClient } from "convex/react";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache";
import { getFunctionName, type FunctionReference } from "convex/server";
import { convexToJson, type Value } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_STATS_CARDS } from "@/components/admin-stats/admin-stats-cards";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdminStatsPage } from "./admin-stats-page";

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

const WEEK_STATS = {
  launchDay: "2026-12-01",
  grouping: "week" as const,
  latestIndex: 0,
  periods: [
    {
      key: "2026-12-27",
      signups: 3,
      notes: 8,
      highlights: 6,
      verseLinks: 3,
      practiceTries: 11,
      versesMemorized: 5,
      versesMastered: 2,
      passagesMemorized: 2,
      passagesMastered: 1,
      activeUsers: 9,
      practiceUsers: 4,
      visitors: 15,
    },
  ],
};

type LiveWatch = {
  refs: number;
  error: Error | null;
  value: typeof WEEK_STATS;
};

/**
 * Mirrors ConvexReactClient: creating a Watch is stateless; onUpdate
 * subscribes. Results stay only while a subscriber holds the query, which is
 * how convex-helpers cached useQuery keeps a failed watch alive for 5 minutes.
 */
function createSharedWatchClient(failNext: { current: boolean }) {
  const live = new Map<string, LiveWatch>();
  let requestCount = 0;

  const watchQuery = (
    query: FunctionReference<"query">,
    args: Record<string, unknown> = {},
  ) => {
    const key = JSON.stringify([
      getFunctionName(query),
      convexToJson(args as Value),
    ]);
    return {
      onUpdate: () => {
        let entry = live.get(key);
        if (entry === undefined) {
          entry = {
            refs: 0,
            error: failNext.current ? new Error("offline") : null,
            value: WEEK_STATS,
          };
          live.set(key, entry);
          requestCount += 1;
        }
        entry.refs += 1;
        const watch = entry;
        return () => {
          watch.refs -= 1;
          if (watch.refs === 0) live.delete(key);
        };
      },
      localQueryResult: () => {
        const entry = live.get(key);
        if (entry === undefined) return undefined;
        if (entry.error) throw entry.error;
        return entry.value;
      },
    };
  };

  return {
    client: { watchQuery } as unknown as ConvexReactClient,
    getRequestCount: () => requestCount,
  };
}

function renderWithQueryCache(client: ConvexReactClient) {
  return render(
    <ConvexProvider client={client}>
      <ConvexQueryCacheProvider>
        <TooltipProvider delayDuration={0}>
          <AdminStatsPage />
        </TooltipProvider>
      </ConvexQueryCacheProvider>
    </ConvexProvider>,
  );
}

describe("AdminStatsPage retry against the query cache (A6)", () => {
  it("issues a fresh adminStats:get after Try again", async () => {
    const user = userEvent.setup();
    const failNext = { current: true };
    const { client, getRequestCount } = createSharedWatchClient(failNext);
    renderWithQueryCache(client);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn't load stats.",
    );
    const failedRequests = getRequestCount();
    expect(failedRequests).toBeGreaterThan(0);

    failNext.current = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Active users" }),
      ).toBeInTheDocument();
    });
    expect(getRequestCount()).toBeGreaterThan(failedRequests);
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual(
      ADMIN_STATS_CARDS.map((card) => card.name),
    );
    expect(screen.queryByText("Couldn't load stats.")).toBeNull();
  });
});
