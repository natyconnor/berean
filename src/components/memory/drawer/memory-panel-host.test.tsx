import type { AnchorHTMLAttributes, ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VerseDetailData } from "@/components/memory/verse-detail";
import { DAY_MS } from "@/lib/memory-scheduler";
import { convexMock, LOADING, pageOf } from "@/test/convex-mock";
import { packGoal, passageGoal, todayModel } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { MemoryPanelHost, MemoryPanelPage } from "./memory-panel-host";

const NOW = Date.UTC(2026, 9, 9, 18, 0, 0);

const mocks = vi.hoisted(() => ({
  locationState: {},
  navigate: vi.fn(),
  canGoBack: false,
  toastSuccess: vi.fn(),
}));

const today = convexMock.query(api.memoryHome.today);
const stopMemorizing = convexMock.mutation(api.verseMemory.stopMemorizing);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
  useLocation: ({
    select,
  }: {
    select: (location: { state: typeof mocks.locationState }) => unknown;
  }) => select({ state: mocks.locationState }),
  useCanGoBack: () => mocks.canGoBack,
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

vi.mock("@/components/memory/memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: vi.fn() }),
}));

vi.mock("@/hooks/use-live-now", () => ({
  useLiveNow: () => NOW,
  getSessionNow: () => NOW,
}));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "UTC",
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: vi.fn() },
}));

const TODAY = todayModel({
  state: "work",
  counts: { learningVerses: 1, passageSessions: 1, reviews: 2 },
  hasAnythingMemorized: true,
  totalInMemory: 12,
  statusCounts: { learning: 4, memorized: 8, mastered: 0 },
  goals: [
    passageGoal(NOW, {
      todayStep: {
        label:
          "Day 1 of 3 for verses 5–6: read them, then type them with first letters",
        ladderDay: 1,
      },
      lastActivityAt: NOW - 60_000,
      lastPracticedAt: NOW - 60_000,
    }),
    packGoal(NOW, {
      memberLabels: ["Luke 9:23–24", "Matthew 6:33", "Romans 12:2"],
    }),
  ],
});

const VERSE_REF_ID = "j97xyz_9-Q" as Id<"verseRefs">;

const VERSE_DETAIL: VerseDetailData = {
  verseRefId: VERSE_REF_ID,
  book: "Romans",
  chapter: 8,
  startVerse: 28,
  endVerse: 28,
  isHearted: true,
  heartedAt: NOW - 20 * DAY_MS,
  inMemory: true,
  isDue: true,
  status: "reviewing",
  learnStage: 3,
  stageReps: 0,
  ease: 2.5,
  intervalDays: 8,
  dueAt: NOW - 1000,
  lapses: 0,
  consecutiveCorrect: 3,
  lastReviewedAt: NOW - 8 * DAY_MS,
  startedOverAt: undefined,
  attempts: [
    {
      quality: "exact",
      accuracy: 96,
      stage: 3,
      mode: "review",
      createdAt: NOW - 8 * DAY_MS,
    },
  ],
  difficulty: null,
};

function renderHost(panel: string | undefined, from?: "verses") {
  return renderWithProviders(<MemoryPanelHost panel={panel} from={from} />);
}

beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.canGoBack = false;
  convexMock.query(api.verseMemory.verseDetail).mockReturnValue(VERSE_DETAIL);
});

describe("MemoryPanelHost", () => {
  beforeEach(() => {
    mocks.toastSuccess.mockReset();
    today.mockReturnValue(TODAY);
    convexMock.query(api.verseMemory.listLibrary).mockReturnValue(pageOf([]));
  });

  it("hands focus back to what opened it when it closes", async () => {
    const opener = document.createElement("a");
    opener.href = "/memory?panel=verses";
    opener.textContent = "Your verses";
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = renderHost("verses");
    expect(screen.getByRole("heading", { name: "Your verses" })).toHaveFocus();
    rerender(<MemoryPanelHost panel={undefined} from={undefined} />);

    await waitFor(() => expect(opener).toHaveFocus());
    opener.remove();
  });

  it("opens Your verses for ?panel=verses with its title focused", () => {
    renderHost("verses");

    const dialog = screen.getByRole("dialog", { name: "Your verses" });
    const title = within(dialog).getByRole("heading", { name: "Your verses" });
    expect(title).toHaveFocus();
    expect(
      within(dialog).getByRole("link", { name: "Open full page" }),
    ).toHaveAttribute("href", "/memory/verses");
    expect(
      within(dialog).getByRole("link", { name: /Your progress/ }),
    ).toHaveAttribute("href", "/memory?panel=progress");

    const overview = within(dialog).getByRole("region", { name: "Overview" });
    expect(overview).toHaveTextContent(
      "12 verses · 1 passage · 1 pack4 due today",
    );
    expect(
      within(dialog).getByRole("heading", { name: "Passages and packs · 2" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Continue Psalm 16" }),
    ).toHaveAttribute(
      "href",
      "/memory/psalm16/learn?return=%2Fmemory%2Fverses",
    );
    expect(
      within(dialog).getByRole("link", { name: "Review Merced Team" }),
    ).toHaveAttribute(
      "href",
      "/memory/merced/review?return=%2Fmemory%2Fverses",
    );
    expect(
      within(dialog).queryByRole("button", { name: /^Sort/ }),
    ).not.toBeInTheDocument();
  });

  it("sends a pack with learning and reviews to its scoped Today session", () => {
    today.mockReturnValue({
      ...TODAY,
      goals: TODAY.goals.map((goal) =>
        goal.kind === "pack" ? { ...goal, learningToday: 1 } : goal,
      ),
    });
    renderHost("verses");

    const dialog = screen.getByRole("dialog", { name: "Your verses" });
    expect(
      within(dialog).getByRole("link", { name: "Continue Merced Team" }),
    ).toHaveAttribute(
      "href",
      "/memory/today?packId=merced&return=%2Fmemory%2Fverses",
    );
  });

  it("offers Practice on a pack with nothing due", () => {
    today.mockReturnValue({
      ...TODAY,
      goals: TODAY.goals.map((goal) =>
        goal.kind === "pack"
          ? { ...goal, hasWorkToday: false, reviewsDue: [] }
          : goal,
      ),
    });
    renderHost("verses");

    const dialog = screen.getByRole("dialog", { name: "Your verses" });
    expect(
      within(dialog).getByRole("link", { name: "Practice Merced Team" }),
    ).toHaveAttribute(
      "href",
      "/memory/merced/practice?return=%2Fmemory%2Fverses",
    );
  });

  it("counts a passage without saying there are 0 verses", () => {
    today.mockReturnValue({
      ...TODAY,
      totalInMemory: 0,
      statusCounts: { learning: 0, memorized: 0, mastered: 0 },
      goals: TODAY.goals.filter((goal) => goal.kind === "passage"),
    });
    renderHost("verses");

    const overview = screen.getByRole("region", { name: "Overview" });
    expect(overview).toHaveTextContent(/^1 passage/);
    expect(overview).not.toHaveTextContent(/0 (mastered|memorized|learning)/);
  });

  it("still lists a pack when nothing is in Memory", () => {
    today.mockReturnValue(
      todayModel({
        emptyPacks: [
          { packId: "idle" as Id<"packs">, title: "Idle", createdAt: 1 },
        ],
      }),
    );
    renderHost("verses");

    expect(screen.queryByText(/Nothing here yet/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Idle/ })).toBeInTheDocument();
  });

  it("swaps to a goal's detail with from=verses", async () => {
    renderHost("verses");
    const dialog = screen.getByRole("dialog", { name: "Your verses" });

    await userEvent.click(
      within(dialog).getByRole("link", { name: /^Merced Team/ }),
    );

    expect(mocks.navigate).toHaveBeenCalledWith({
      href: "/memory?panel=pack%3Amerced&from=verses",
    });
  });

  it("closes with × and Esc by replacing the entry with plain Today", async () => {
    convexMock
      .mutation(api.passageMemory.ensureDueBackfill)
      .mockResolvedValue(null);
    convexMock.query(api.verseMemory.memoryStats).mockReturnValue(LOADING);
    convexMock.query(api.verseMemory.memoryStatus).mockReturnValue(LOADING);
    convexMock.query(api.verseMemory.reviewActivity).mockReturnValue(LOADING);
    convexMock.query(api.verseMemory.reviewForecast).mockReturnValue(LOADING);
    renderHost("progress");
    expect(
      screen.getByRole("dialog", { name: "Your progress" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      to: "/memory",
      search: {},
      replace: true,
    });

    mocks.navigate.mockClear();
    await userEvent.keyboard("{Escape}");
    expect(mocks.navigate).toHaveBeenLastCalledWith({
      to: "/memory",
      search: {},
      replace: true,
    });
  });

  it("shows ‹ Your verses after a swap and focuses the new title", () => {
    const { rerender } = renderHost("verses");

    rerender(<MemoryPanelHost panel={`verse:${VERSE_REF_ID}`} from="verses" />);

    const dialog = screen.getByRole("dialog", { name: "Romans 8:28" });
    expect(
      within(dialog).getByRole("heading", { name: "Romans 8:28" }),
    ).toHaveFocus();
    expect(
      within(dialog).getByRole("link", { name: "Back to Your verses" }),
    ).toHaveAttribute("href", "/memory?panel=verses");
    expect(
      within(dialog).getByRole("link", { name: "Open full page" }),
    ).toHaveAttribute("href", `/memory/verse/${VERSE_REF_ID}?from=verses`);
    expect(
      within(dialog).getByRole("link", { name: "Review" }),
    ).toHaveAttribute(
      "href",
      `/memory/review?book=Romans&chapter=8&startVerse=28&endVerse=28&return=${encodeURIComponent(`/memory/verse/${VERSE_REF_ID}`)}`,
    );
  });

  it("has no back link without from=verses", () => {
    renderHost(`verse:${VERSE_REF_ID}`);
    expect(
      screen.queryByRole("link", { name: "Back to Your verses" }),
    ).not.toBeInTheDocument();
  });

  it("ignores unknown panels", () => {
    renderHost("nope");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("confirms Stop memorizing, then goes back to Your verses", async () => {
    stopMemorizing.mockResolvedValue(null);
    renderHost(`verse:${VERSE_REF_ID}`, "verses");

    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Stop memorizing" }),
    );

    const confirm = await screen.findByRole("dialog", {
      name: "Stop memorizing Romans 8:28?",
    });
    expect(
      within(confirm).getByText("Your progress is saved if you start again."),
    ).toBeInTheDocument();
    await userEvent.click(
      within(confirm).getByRole("button", { name: "Stop memorizing" }),
    );

    await waitFor(() =>
      expect(stopMemorizing).toHaveBeenCalledWith(
        expect.objectContaining({ verseRefId: VERSE_REF_ID }),
      ),
    );
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenLastCalledWith({
        href: "/memory?panel=verses",
        replace: true,
      }),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      "Stopped memorizing Romans 8:28.",
    );
  });
});

describe("MemoryPanelPage", () => {
  it("shows verse not found for a junk id", () => {
    renderWithProviders(
      <MemoryPanelPage
        panel={{ kind: "verse", verseRefId: "xyz" }}
        from={undefined}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Verse not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This verse isn't in your Memory. It may have been removed.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Romans 8:28" }),
    ).not.toBeInTheDocument();
  });

  it("links back to Your verses and returns sessions to the page", () => {
    renderWithProviders(
      <MemoryPanelPage
        panel={{ kind: "verse", verseRefId: VERSE_REF_ID }}
        from="verses"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Romans 8:28" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to Your verses" }),
    ).toHaveAttribute("href", "/memory/verses");
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      `/memory/review?book=Romans&chapter=8&startVerse=28&endVerse=28&return=${encodeURIComponent(`/memory/verse/${VERSE_REF_ID}?from=verses`)}`,
    );
    expect(
      screen.queryByRole("link", { name: "Open full page" }),
    ).not.toBeInTheDocument();
  });

  it("goes to plain Today for ‹ Today, even with history", async () => {
    mocks.canGoBack = true;
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderWithProviders(
      <MemoryPanelPage
        panel={{ kind: "verse", verseRefId: VERSE_REF_ID }}
        from={undefined}
      />,
    );

    const link = screen.getByRole("link", { name: "Back to Today" });
    expect(link).toHaveAttribute("href", "/memory");
    await userEvent.click(link);
    expect(mocks.navigate).toHaveBeenCalledWith({ href: "/memory" });
    expect(back).not.toHaveBeenCalled();
    back.mockRestore();
  });

  it("goes to the Your verses page for ‹ Your verses", async () => {
    mocks.canGoBack = true;
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    renderWithProviders(
      <MemoryPanelPage
        panel={{ kind: "verse", verseRefId: VERSE_REF_ID }}
        from="verses"
      />,
    );

    await userEvent.click(
      screen.getByRole("link", { name: "Back to Your verses" }),
    );
    expect(mocks.navigate).toHaveBeenCalledWith({ href: "/memory/verses" });
    expect(back).not.toHaveBeenCalled();
    back.mockRestore();
  });
});
