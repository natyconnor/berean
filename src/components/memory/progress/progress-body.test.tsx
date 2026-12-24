import type { AnchorHTMLAttributes, ReactNode } from "react";
import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TodayGoal, TodayModelResult } from "@/hooks/use-today-model";
import {
  dismissLearnPackForToday,
  learnDismissDayKey,
} from "@/lib/learn-dismissed-packs";
import { DAY_MS } from "@/lib/memory-scheduler";
import { convexMock, LOADING } from "@/test/convex-mock";
import { memoryStats } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ProgressBody } from "./progress-body";

const NOW = Date.UTC(2026, 9, 9, 18, 0, 0);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({
    to,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string;
    children: ReactNode;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/hooks/use-live-now", () => ({
  useLiveNow: () => NOW,
}));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "UTC",
}));

const EMPTY_ACTIVITY = {
  heatmap: Array.from({ length: 30 }, (_, i) => ({
    dayStart: NOW - (29 - i) * DAY_MS,
    count: 0,
  })),
  trend: Array.from({ length: 30 }, (_, i) => ({
    dayStart: NOW - (29 - i) * DAY_MS,
    average: null,
    count: 0,
  })),
};

const today = convexMock.query(api.memoryHome.today);
const getMemoryStats = convexMock.query(api.verseMemory.memoryStats);

const TODAY_BASE: TodayModelResult = {
  state: "work",
  counts: { learningVerses: 1, passageSessions: 0, reviews: 0 },
  doneToday: { learningSteps: 0, reviews: 0 },
  startedToday: false,
  nextReviewAt: null,
  hasAnythingMemorized: false,
  totalInMemory: 0,
  statusCounts: { learning: 0, memorized: 0, mastered: 0 },
  goals: [],
  emptyPacks: [],
};

const VERSE_GOAL: TodayGoal = {
  kind: "verse",
  verseRefId: "john316" as Id<"verseRefs">,
  title: "John 3:16",
  book: "John",
  chapter: 3,
  startVerse: 16,
  endVerse: 16,
  status: "learning",
  learnStage: 0,
  intervalDays: 0,
  masteryFraction: 0,
  hasWorkToday: true,
  nextDueAt: NOW,
  createdAt: NOW - DAY_MS,
  lastActivityAt: NOW - DAY_MS,
  lastPracticedAt: null,
};

describe("ProgressBody", () => {
  beforeEach(() => {
    convexMock
      .mutation(api.passageMemory.ensureDueBackfill)
      .mockResolvedValue(null);
    getMemoryStats.mockReturnValue(memoryStats({ learning: 1, total: 1 }));
    convexMock.query(api.verseMemory.reviewForecast).mockReturnValue(LOADING);
    convexMock
      .query(api.verseMemory.reviewActivity)
      .mockReturnValue(EMPTY_ACTIVITY);
    convexMock.query(api.verseMemory.memoryStatus).mockReturnValue({
      new: 0,
      learning: 1,
      reviewing: 0,
      mastered: 0,
      total: 1,
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("shows KPIs, goal rows and chart placeholders when goals exist but there's no practice yet", () => {
    today.mockReturnValue({
      ...TODAY_BASE,
      totalInMemory: 1,
      statusCounts: { learning: 1, memorized: 0, mastered: 0 },
      goals: [VERSE_GOAL],
    });

    renderWithProviders(<ProgressBody />);

    expect(
      screen.queryByText(
        "Your progress will show up here after your first session.",
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Due today")).toBeInTheDocument();
    expect(screen.getByText("In memory")).toBeInTheDocument();
    expect(screen.getByText("30d accuracy")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Learning and mastery by goal" }),
    ).toBeInTheDocument();
    expect(screen.getByText("John 3:16")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Practice" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Accuracy trend" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Shows up after your first session."),
    ).toHaveLength(2);
  });

  it("shows the empty state when nothing has been started", () => {
    today.mockReturnValue(TODAY_BASE);

    renderWithProviders(<ProgressBody />);

    expect(
      screen.getByText(
        "Your progress will show up here after your first session.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute(
      "href",
      "/memory",
    );
    expect(screen.queryByText("Due today")).not.toBeInTheDocument();
  });

  it("leaves passages set aside today out of due today", () => {
    today.mockReturnValue(TODAY_BASE);
    renderWithProviders(<ProgressBody />);
    expect(getMemoryStats).toHaveBeenLastCalledWith(
      expect.objectContaining({ now: NOW, dismissedPackIds: undefined }),
    );

    act(() => dismissLearnPackForToday("psalm16", learnDismissDayKey(NOW)));

    expect(getMemoryStats).toHaveBeenLastCalledWith(
      expect.objectContaining({ now: NOW, dismissedPackIds: ["psalm16"] }),
    );
  });
});
