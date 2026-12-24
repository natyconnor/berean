import type { HTMLAttributes, ReactNode } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FeatureHintRecord } from "@/components/tutorial/staged-onboarding-context";
import { StagedOnboardingProvider } from "@/components/tutorial/staged-onboarding-provider";
import { useFeatureHint } from "@/components/tutorial/use-feature-hint";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import { DAY_MS } from "@/lib/memory-scheduler";
import type { OnboardingMilestones } from "@/lib/staged-onboarding-thresholds";
import { convexMock, LOADING } from "@/test/convex-mock";
import { packGoal, passageGoal, todayModel } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import { TodayPage } from "./today-page";

const MONDAY_OCT_12_2026 = Date.UTC(2026, 9, 12, 18);

const WELCOME_COPY =
  "Store up God's word in your heart. Work on your verses a little each day, and slowly but surely you'll learn and master them, whether it's one verse or a whole chapter.";

const STUDY_HINT_TITLE = "Study is ready";

const todayQuery = convexMock.query(api.memoryHome.today);
const markHintShown = convexMock.mutation(api.onboarding.markHintShown);
const dismissHint = convexMock.mutation(api.onboarding.dismissHint);

vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  useReducedMotion: () => false,
  motion: {
    div: ({
      children,
      initial,
      animate,
      exit,
      transition,
      ...props
    }: HTMLAttributes<HTMLDivElement> & {
      children?: ReactNode;
      initial?: unknown;
      animate?: unknown;
      exit?: unknown;
      transition?: unknown;
    }) => {
      void initial;
      void animate;
      void exit;
      void transition;
      return <div {...props}>{children}</div>;
    },
  },
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/hooks/use-memorize-start", () => ({
  useMemorizeStart: () => ({ start: vi.fn(), pending: false }),
  memorizeStartHref: () => "/memory/learn",
}));

vi.mock("@/components/memory/memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: vi.fn() }),
}));

vi.mock("@/hooks/use-esv-reference", () => ({
  useEsvReference: () => ({ data: null, loading: false, error: null }),
}));

vi.mock("@/hooks/use-live-now", () => ({
  useLiveNow: () => MONDAY_OCT_12_2026,
}));
vi.mock("@/lib/viewer-timezone", () => ({ getViewerTimeZone: () => "UTC" }));
vi.mock("@/lib/preview-test-tools", () => ({
  isPreviewTestToolsEnabled: () => false,
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const milestones: OnboardingMilestones = {
  notesCount: 0,
  taggedNotesCount: 0,
  distinctTagCount: 0,
  heartsCount: 0,
  hasInlineVerseLink: false,
  hasExplicitVerseLink: false,
  starterTagCount: 0,
  customTagCount: 0,
};

const WORK_TODAY = todayModel({
  state: "work",
  counts: { learningVerses: 4, passageSessions: 1, reviews: 5 },
  nextReviewAt: MONDAY_OCT_12_2026 + DAY_MS,
  hasAnythingMemorized: true,
  totalInMemory: 17,
  statusCounts: { learning: 9, memorized: 8, mastered: 0 },
  goals: [passageGoal(MONDAY_OCT_12_2026), packGoal(MONDAY_OCT_12_2026)],
});

const FIRST_RUN_TODAY = todayModel({ state: "firstRun" });

function HoldingHint() {
  const state = useFeatureHint(FEATURE_HINTS.STUDY_REVEAL_AFTER_NOTES, true);
  if (!state.pending) return null;
  return <p>{STUDY_HINT_TITLE}</p>;
}

function TodayHarness({
  hints = [],
  isLoading = false,
  withOnboarding = true,
  showToday = true,
  holdSlot = false,
}: {
  hints?: FeatureHintRecord[];
  isLoading?: boolean;
  withOnboarding?: boolean;
  showToday?: boolean;
  holdSlot?: boolean;
}) {
  const today = showToday ? <TodayPage /> : null;
  if (!withOnboarding) return today;
  return (
    <StagedOnboardingProvider
      milestones={milestones}
      hints={hints}
      isLoading={isLoading}
    >
      {holdSlot ? <HoldingHint /> : null}
      {today}
    </StagedOnboardingProvider>
  );
}

function expectBefore(earlier: HTMLElement, later: HTMLElement) {
  expect(
    earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).not.toBe(0);
}

async function mountTodayWhileAnotherHintHoldsTheSlot() {
  todayQuery.mockReturnValue(FIRST_RUN_TODAY);
  const view = renderWithProviders(<TodayHarness showToday={false} holdSlot />);
  await waitFor(() => {
    expect(screen.getByText(STUDY_HINT_TITLE)).toBeInTheDocument();
  });
  vi.useFakeTimers();
  view.rerender(<TodayHarness showToday holdSlot />);
  act(() => {
    vi.advanceTimersByTime(999);
  });
  expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();
  expect(screen.getByText(STUDY_HINT_TITLE)).toBeInTheDocument();
  return view;
}

describe("Today welcome explainer", () => {
  beforeEach(() => {
    localStorage.clear();
    todayQuery.mockReturnValue(LOADING);
    convexMock.query(api.savedVerses.listNotMemorizing).mockReturnValue([]);
    convexMock.query(api.verseMemory.memorizeStatuses).mockReturnValue(LOADING);
    convexMock.query(api.verseMemory.reviewActivity).mockReturnValue(LOADING);
    convexMock.query(api.verseMemory.reviewForecast).mockReturnValue(LOADING);
    markHintShown.mockResolvedValue(null);
    dismissHint.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("explains Memory on a first visit when nothing is memorized yet", async () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    renderWithProviders(<TodayHarness />);

    const callout = await screen.findByRole("status");
    expect(within(callout).getByText("Welcome to Memory")).toBeInTheDocument();
    expect(within(callout).getByText(WELCOME_COPY)).toBeInTheDocument();
    expect(
      within(callout).getByRole("button", { name: "Dismiss" }),
    ).toBeInTheDocument();
    expect(within(callout).getAllByRole("button")).toHaveLength(1);
    expect(callout).toHaveClass(
      "px-4",
      "py-3",
      "text-sm",
      "sm:px-5",
      "mx-auto",
      "max-w-[920px]",
    );
    expect(callout).not.toHaveClass("sticky");
    expect(callout).not.toHaveClass("fixed");
    const viewport = callout.closest("[data-slot=scroll-area-viewport]");
    expect(viewport).toHaveAttribute("data-contain-inline-size");
    expect(viewport?.parentElement).toHaveClass("min-w-0");

    expect(screen.getByText("Start here")).toBeInTheDocument();
    expect(screen.getAllByText("Welcome to Memory")).toHaveLength(1);
    expect(
      screen.queryByRole("heading", { name: "Welcome to Memory" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Memory lives here")).not.toBeInTheDocument();
    expectBefore(
      callout,
      screen.getByRole("heading", {
        name: "What do you want to memorize first?",
      }),
    );
    expect(callout.closest("header")).toBeNull();
  });

  it("shows the explainer above Today when there is already work", async () => {
    convexMock
      .mutation(api.passageMemory.ensureDueBackfill)
      .mockResolvedValue(null);
    todayQuery.mockReturnValue(WORK_TODAY);
    renderWithProviders(<TodayHarness />);

    const callout = await screen.findByRole("status");
    expect(within(callout).getByText("Welcome to Memory")).toBeInTheDocument();
    expect(within(callout).getByText(WELCOME_COPY)).toBeInTheDocument();
    expect(
      within(callout).getByRole("button", { name: "Dismiss" }),
    ).toBeInTheDocument();
    expect(callout).toHaveClass("px-4", "py-3", "text-sm", "sm:px-5");
    expect(callout).not.toHaveClass("max-w-[920px]");
    expect(screen.queryByText("Memory lives here")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expectBefore(
      callout,
      screen.getByRole("heading", { name: "5 to learn · 5 to review" }),
    );
    expect(callout.closest("header")).toBeNull();
  });

  it("hides the explainer after Dismiss and on a later visit", async () => {
    const user = userEvent.setup();
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    const view = renderWithProviders(<TodayHarness />);
    await screen.findByRole("button", { name: "Dismiss" });

    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    view.unmount();
    renderWithProviders(
      <TodayHarness
        hints={[{ hintId: "memory-first-open-explainer", dismissedAt: 1 }]}
      />,
    );
    await expect(
      screen.findByText("Welcome to Memory", undefined, { timeout: 300 }),
    ).rejects.toThrow();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the explainer again after feature hints are reset", async () => {
    const user = userEvent.setup();
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    const view = renderWithProviders(<TodayHarness />);
    await user.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    view.unmount();
    renderWithProviders(<TodayHarness hints={[]} />);

    expect(await screen.findByText("Welcome to Memory")).toBeInTheDocument();
    expect(screen.getByText(WELCOME_COPY)).toBeInTheDocument();
  });

  it("shows only the Memory explainer when another hint is also eligible", async () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    renderWithProviders(<TodayHarness holdSlot showToday />);

    expect(await screen.findByText("Welcome to Memory")).toBeInTheDocument();
    expect(screen.queryByText(STUDY_HINT_TITLE)).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("shows the explainer when another hint frees the slot within a second", async () => {
    const view = await mountTodayWhileAnotherHintHoldsTheSlot();

    view.rerender(<TodayHarness showToday />);
    act(() => {
      vi.advanceTimersToNextTimer();
    });

    expect(screen.getByText("Welcome to Memory")).toBeInTheDocument();
    expect(screen.queryByText(STUDY_HINT_TITLE)).not.toBeInTheDocument();
  });

  it("does not pop the explainer in when the slot frees after a second", async () => {
    const view = await mountTodayWhileAnotherHintHoldsTheSlot();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    view.rerender(<TodayHarness showToday />);
    act(() => {
      vi.advanceTimersToNextTimer();
    });

    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();
    expect(screen.queryByText(STUDY_HINT_TITLE)).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("does not render the explainer over the Today skeleton", () => {
    const view = renderWithProviders(<TodayHarness />);
    expect(screen.getByLabelText("Loading Today")).toBeInTheDocument();
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    vi.useFakeTimers();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    view.rerender(<TodayHarness />);
    act(() => {
      vi.advanceTimersToNextTimer();
    });

    expect(screen.queryByLabelText("Loading Today")).not.toBeInTheDocument();
    expect(screen.getByText("Welcome to Memory")).toBeInTheDocument();
  });

  it("hides the explainer while hint history is still loading", () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    const view = renderWithProviders(<TodayHarness isLoading />);
    expect(
      screen.getByRole("heading", {
        name: "What do you want to memorize first?",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    vi.useFakeTimers();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByText("Welcome to Memory")).not.toBeInTheDocument();

    view.rerender(<TodayHarness isLoading={false} />);
    act(() => {
      vi.advanceTimersToNextTimer();
    });

    expect(screen.getByText("Welcome to Memory")).toBeInTheDocument();
  });

  it("does not show the explainer when onboarding is unavailable", async () => {
    todayQuery.mockReturnValue(FIRST_RUN_TODAY);
    renderWithProviders(<TodayHarness withOnboarding={false} />);

    expect(screen.getByText("Start here")).toBeInTheDocument();
    await expect(
      screen.findByText("Welcome to Memory", undefined, { timeout: 300 }),
    ).rejects.toThrow();
    // Any other mutation fails the test by itself: none is set up.
    expect(markHintShown).not.toHaveBeenCalled();
    expect(dismissHint).not.toHaveBeenCalled();
  });
});
