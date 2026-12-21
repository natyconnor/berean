import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetApplyLeftoverHeldAttemptsForTests } from "@/hooks/use-apply-leftover-held-attempts";
import { resetEnsureInMemoryBackfillForTests } from "@/hooks/use-ensure-in-memory-backfill";
import {
  noteDueBadgeItem,
  notePassageDueBadgeAfterSave,
  noteVerseDueBadgeAfterSave,
  resetDueBadgeSession,
} from "@/lib/due-badge-session";
import {
  clearLearnPackDismissal,
  dismissLearnPackForToday,
  learnDismissDayKey,
} from "@/lib/learn-dismissed-packs";
import {
  DAY_MS,
  EASE_START,
  MIN_LEARNING_LOCK_MS,
  type MemorySchedule,
} from "@/lib/memory-scheduler";
import { clearModeLastLocations } from "@/lib/mode-last-location";
import { PASSAGE_MAX_ADDS_PER_DAY } from "@/lib/passage-frontier";
import { ModeDock } from "./mode-dock";

const mocks = vi.hoisted(() => ({
  ensureInMemoryBackfill: vi
    .fn<(args?: { now?: number }) => Promise<null>>()
    .mockResolvedValue(null),
  applyLeftoverHeldAttempts: vi
    .fn<
      (args?: { now?: number }) => Promise<{
        applied: number;
        verses: unknown[];
        passages: unknown[];
      }>
    >()
    .mockResolvedValue({ applied: 0, verses: [], passages: [] }),
  isAuthenticated: true,
  navigate: vi.fn(),
  useLocation: vi.fn(() => ({
    pathname: "/passage/John-1",
    href: "/passage/John-1",
  })),
  useQuery: vi.fn((_query: unknown, args?: unknown): number | undefined => {
    if (args === "skip") return undefined;
    if (args && typeof args === "object" && "now" in args) return 3;
    return undefined;
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  useLocation: mocks.useLocation,
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({ backPassageId: "John-1" }),
}));

vi.mock("convex/react", () => ({
  useQuery: (query: unknown, args?: unknown) => mocks.useQuery(query, args),
  useMutation: () => (args?: { now?: number }) => {
    if (args && "now" in args) return mocks.ensureInMemoryBackfill(args);
    return mocks.applyLeftoverHeldAttempts(args ?? {});
  },
  useConvexAuth: () => ({
    isAuthenticated: mocks.isAuthenticated,
    isLoading: false,
  }),
}));

vi.mock("@/components/tutorial/feature-callout", () => ({
  FeatureCallout: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

describe("ModeDock last-mode restore", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.useQuery.mockClear();
    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    clearModeLastLocations();
  });

  afterEach(() => {
    clearModeLastLocations();
  });

  it("restores the last Memory href after switching back from Notes", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/pack-abc",
      href: "/memory/pack-abc",
    });
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-3",
      href: "/passage/John-3?startVerse=16",
    });
    rerender(<ModeDock />);

    const memoryLink = screen.getByRole("link", { name: "Memory" });
    expect(memoryLink).toHaveAttribute("href", "/memory/pack-abc");

    await user.click(memoryLink);
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/memory/$packId",
      params: { packId: "pack-abc" },
      search: {},
    });
  });

  it("opens Today after a session that the reader sent into Memory", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/memory/learn",
      href: "/memory/learn?book=john&chapter=2&startverse=5&endverse=5&return=%2Fpassage%2Fjohn-2",
    });
    rerender(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/passage/john-2",
      href: "/passage/john-2",
    });
    rerender(<ModeDock />);

    const memoryLink = screen.getByRole("link", { name: "Memory" });
    expect(memoryLink).toHaveAttribute("href", "/memory");
    await user.click(memoryLink);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/memory" });
  });

  it("restores the last Notes href, including search, after leaving Memory", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/passage/Romans-8",
      href: "/passage/Romans-8?startVerse=28&mode=compose",
    });
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    rerender(<ModeDock />);

    const notesLink = screen.getByRole("link", { name: "Notes" });
    expect(notesLink).toHaveAttribute(
      "href",
      "/passage/Romans-8?startVerse=28&mode=compose",
    );

    await user.click(notesLink);
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/passage/$passageId",
      params: { passageId: "Romans-8" },
      // A stored link from before Compose/Read was removed: mode is dropped.
      search: {
        startVerse: 28,
        endVerse: 28,
      },
    });
  });

  it("does not treat settings as a Notes location after leaving Settings", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/settings",
      href: "/settings",
    });
    rerender(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    rerender(<ModeDock />);

    expect(screen.getByRole("link", { name: "Notes" })).toHaveAttribute(
      "href",
      "/passage/John-1",
    );
    expect(screen.getByRole("link", { name: "Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
  });
});

describe("ModeDock route visibility", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.useQuery.mockClear();
    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    clearModeLastLocations();
  });

  afterEach(() => {
    clearModeLastLocations();
  });

  it("does not render on Settings or nested settings routes", () => {
    for (const pathname of ["/settings", "/settings/tags"]) {
      mocks.useLocation.mockReturnValue({ pathname, href: pathname });
      const { unmount } = render(<ModeDock />);
      expect(
        screen.queryByRole("navigation", { name: "Mode" }),
      ).not.toBeInTheDocument();
      unmount();
    }
  });

  it("does not render on terms, privacy, or license paths", () => {
    for (const pathname of ["/terms", "/privacy", "/license"]) {
      mocks.useLocation.mockReturnValue({ pathname, href: pathname });
      const { unmount } = render(<ModeDock />);
      expect(
        screen.queryByRole("navigation", { name: "Mode" }),
      ).not.toBeInTheDocument();
      unmount();
    }
  });

  it("restores the dock after leaving Settings", () => {
    const { rerender } = render(<ModeDock />);
    expect(
      screen.getByRole("navigation", { name: "Mode" }),
    ).toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/settings",
      href: "/settings",
    });
    rerender(<ModeDock />);
    expect(
      screen.queryByRole("navigation", { name: "Mode" }),
    ).not.toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    rerender(<ModeDock />);
    expect(
      screen.getByRole("navigation", { name: "Mode" }),
    ).toBeInTheDocument();
  });

  it("does not cycle modes with the dock shortcut on Settings", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/settings",
      href: "/settings",
    });
    render(<ModeDock />);

    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("cycles modes with the dock shortcut on Notes", () => {
    render(<ModeDock />);

    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    expect(mocks.navigate).toHaveBeenCalled();
  });

  it("reopens the last Memory screen when the Memory tab is clicked on a session", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    render(<ModeDock />);

    const memoryLink = screen.getByRole("link", { name: "Memory" });
    expect(memoryLink).toHaveAttribute("href", "/memory/review");
    await user.click(memoryLink);
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/memory/review",
      search: {},
    });
  });

  it("points the Memory tab at the current pack page, matching a click", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/pack-abc",
      href: "/memory/pack-abc",
    });
    render(<ModeDock />);

    const memoryLink = screen.getByRole("link", { name: "Memory" });
    expect(memoryLink).toHaveAttribute("href", "/memory/pack-abc");
    await user.click(memoryLink);
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/memory/$packId",
      params: { packId: "pack-abc" },
      search: {},
    });
  });

  it("keeps the Memory tab on a review after a pack visit, matching its href", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/pack-abc",
      href: "/memory/pack-abc",
    });
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);

    expect(screen.getByRole("link", { name: "Memory" })).toHaveAttribute(
      "href",
      "/memory/review",
    );
  });

  it("points the Memory tab at home when Memory is already home", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    render(<ModeDock />);

    const memoryLink = screen.getByRole("link", { name: "Memory" });
    expect(memoryLink).toHaveAttribute("href", "/memory");
    await user.click(memoryLink);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/memory" });
  });

  it("closes a Memory drawer when the active Memory tab is clicked", async () => {
    const user = userEvent.setup();
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory?panel=verses",
    });
    render(<ModeDock />);

    await user.click(screen.getByRole("link", { name: "Memory" }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/memory" });
  });

  it("still restores the last Memory screen when cycling with the keyboard", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    const { rerender } = render(<ModeDock />);

    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    rerender(<ModeDock />);
    mocks.navigate.mockClear();

    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/memory/review",
      search: {},
    });
  });
});

describe("ModeDock dueCount subscription", () => {
  beforeEach(() => {
    mocks.navigate.mockReset();
    mocks.useQuery.mockClear();
    mocks.useQuery.mockImplementation(
      (_query: unknown, args?: unknown): number | undefined => {
        if (args === "skip") return undefined;
        if (args && typeof args === "object" && "now" in args) return 3;
        return undefined;
      },
    );
    clearModeLastLocations();
    resetDueBadgeSession();
  });

  afterEach(() => {
    clearModeLastLocations();
    localStorage.clear();
    resetDueBadgeSession();
  });

  it("skips live dueCount on Learn, Practice, Review, and pack sessions", () => {
    const paths = [
      "/memory/learn",
      "/memory/practice",
      "/memory/review",
      "/memory/pack123/learn",
      "/memory/pack123/practice",
      "/memory/pack123/review",
    ];
    for (const pathname of paths) {
      mocks.useLocation.mockReturnValue({ pathname, href: pathname });
      mocks.useQuery.mockClear();
      const { unmount } = render(<ModeDock />);
      expect(mocks.useQuery).toHaveBeenCalledWith(expect.anything(), "skip");
      unmount();
    }
  });

  it("subscribes to dueCount on Memory home and keeps the badge after entering a session", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);

    const dueArgs = mocks.useQuery.mock.calls
      .map((call) => call[1])
      .find(
        (args): args is { now: number; tzOffsetMinutes: number } =>
          typeof args === "object" &&
          args !== null &&
          "now" in args &&
          "tzOffsetMinutes" in args,
      );
    expect(dueArgs).toBeDefined();
    expect(typeof dueArgs?.now).toBe("number");
    expect(typeof dueArgs?.tzOffsetMinutes).toBe("number");
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);

    expect(mocks.useQuery).toHaveBeenCalledWith(expect.anything(), "skip");
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();
  });

  it("passes today's set-aside passages and updates when one is set aside", () => {
    mocks.useLocation.mockReturnValue({ pathname: "/memory", href: "/memory" });
    render(<ModeDock />);
    const lastDueArgs = () =>
      mocks.useQuery.mock.calls.at(-1)?.[1] as {
        now: number;
        dismissedPackIds?: string[];
      };
    const dayKey = learnDismissDayKey(lastDueArgs().now);
    expect(lastDueArgs().dismissedPackIds).toBeUndefined();

    act(() => dismissLearnPackForToday("psalm16", dayKey));
    expect(lastDueArgs().dismissedPackIds).toEqual(["psalm16"]);

    act(() => {
      clearLearnPackDismissal("psalm16", dayKey);
    });
    expect(lastDueArgs().dismissedPackIds).toBeUndefined();
  });

  it("counts a passage set aside on an earlier day again", () => {
    mocks.useLocation.mockReturnValue({ pathname: "/memory", href: "/memory" });
    localStorage.setItem(
      "berean:learn-dismissed-packs",
      JSON.stringify({ day: 0, packIds: ["psalm16"] }),
    );
    render(<ModeDock />);
    const args = mocks.useQuery.mock.calls.at(-1)?.[1] as {
      dismissedPackIds?: string[];
    };
    expect(args.dismissedPackIds).toBeUndefined();
  });

  it("counts down the held badge once per item while the query is skipped", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);
    expect(mocks.useQuery).toHaveBeenCalledWith(expect.anything(), "skip");

    act(() => {
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();

    act(() => {
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();

    act(() => {
      noteDueBadgeItem({
        key: "verse:v2",
        countedBefore: true,
        countsAfter: true,
      });
    });
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();
  });

  it("hides the badge when the held count reaches 0", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);

    act(() => {
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: true,
        countsAfter: false,
      });
      noteDueBadgeItem({
        key: "verse:v2",
        countedBefore: true,
        countsAfter: false,
      });
      noteDueBadgeItem({
        key: "verse:v3",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.queryByLabelText(/due today/)).not.toBeInTheDocument();
  });

  it("hides after a John 3:16 plus 3 John session that reaches the real count", () => {
    mocks.useQuery.mockImplementation((_query, args) => {
      if (args === "skip") return undefined;
      if (args && typeof args === "object" && "now" in args) return 2;
      return undefined;
    });
    const now = 1_700_000_000_000;
    const learning: MemorySchedule = {
      status: "learning",
      learnStage: 1,
      stageReps: 0,
      ease: EASE_START,
      intervalDays: 0,
      dueAt: now,
      consecutiveCorrect: 0,
      lapses: 0,
      earlyReviewApplied: false,
    };
    const piece = (
      index: number,
      attachment: "attached" | "learning" | "unreached",
      extra?: { dueAt?: number; learnStage?: number },
    ) => ({
      index,
      book: "John",
      chapter: 1,
      startVerse: index + 1,
      endVerse: index + 1,
      sectionIndex: 0,
      attachment,
      learnStage: extra?.learnStage ?? 2,
      stageReps: 0,
      ...extra,
    });
    const passage = (locked: boolean) => ({
      status: "building" as const,
      dueAt: now,
      addsOnDay: PASSAGE_MAX_ADDS_PER_DAY,
      addDayKey: Math.floor(now / DAY_MS),
      pieces: [
        piece(0, "attached", {
          learnStage: 2,
          ...(locked ? { dueAt: now + DAY_MS } : {}),
        }),
        piece(1, "learning", { learnStage: 2, dueAt: now + DAY_MS }),
        piece(2, "unreached", { learnStage: 0 }),
      ],
    });

    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/memory/today",
      href: "/memory/today",
    });
    rerender(<ModeDock />);

    act(() => {
      noteVerseDueBadgeAfterSave(
        "john-3-16",
        { status: "new", dueAt: now },
        learning,
        now,
      );
      noteVerseDueBadgeAfterSave(
        "john-3-16",
        learning,
        { ...learning, dueAt: now + MIN_LEARNING_LOCK_MS },
        now,
      );
      const before = passage(false);
      const after = passage(true);
      notePassageDueBadgeAfterSave("3john", before, after, now, 0);
      notePassageDueBadgeAfterSave("3john", after, after, now, 0);
    });
    expect(screen.queryByLabelText(/due today/)).not.toBeInTheDocument();
  });

  it("does not invent a badge on a direct-link session, then shows the live count", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    const { rerender } = render(<ModeDock />);
    act(() => {
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.queryByLabelText(/due today/)).not.toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    rerender(<ModeDock />);
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();
  });

  it("restores the live due count after leaving a session", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);
    act(() => {
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();

    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    rerender(<ModeDock />);
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();
  });

  it("counts down That's enough for today from a passage signal, not from dismiss storage alone", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/learn",
      href: "/memory/learn",
    });
    rerender(<ModeDock />);
    const dayKey = learnDismissDayKey(Date.now());
    act(() => dismissLearnPackForToday("psalm16", dayKey));
    expect(screen.getByLabelText("3 verses due today")).toBeInTheDocument();

    act(() => {
      noteDueBadgeItem({
        key: "passage:psalm16",
        countedBefore: true,
        countsAfter: false,
      });
    });
    expect(screen.getByLabelText("2 verses due today")).toBeInTheDocument();
  });

  it("raises the held badge when a unified miss splits into due verses", () => {
    mocks.useLocation.mockReturnValue({
      pathname: "/memory",
      href: "/memory",
    });
    const { rerender } = render(<ModeDock />);
    mocks.useLocation.mockReturnValue({
      pathname: "/memory/review",
      href: "/memory/review",
    });
    rerender(<ModeDock />);

    act(() => {
      noteDueBadgeItem({
        key: "unified:pack1",
        countedBefore: true,
        countsAfter: false,
      });
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: false,
        countsAfter: true,
      });
      noteDueBadgeItem({
        key: "verse:v2",
        countedBefore: false,
        countsAfter: true,
      });
      noteDueBadgeItem({
        key: "verse:v3",
        countedBefore: false,
        countsAfter: true,
      });
    });
    expect(screen.getByLabelText("5 verses due today")).toBeInTheDocument();

    act(() => {
      noteDueBadgeItem({
        key: "unified:pack1",
        countedBefore: true,
        countsAfter: false,
      });
      noteDueBadgeItem({
        key: "verse:v1",
        countedBefore: false,
        countsAfter: true,
      });
    });
    expect(screen.getByLabelText("5 verses due today")).toBeInTheDocument();
  });
});

describe("ModeDock inMemory backfill", () => {
  beforeEach(() => {
    resetEnsureInMemoryBackfillForTests();
    resetApplyLeftoverHeldAttemptsForTests();
    mocks.ensureInMemoryBackfill.mockClear();
    mocks.applyLeftoverHeldAttempts.mockClear();
    mocks.isAuthenticated = true;
    mocks.useLocation.mockReturnValue({
      pathname: "/passage/John-1",
      href: "/passage/John-1",
    });
    clearModeLastLocations();
  });

  afterEach(() => {
    mocks.isAuthenticated = true;
    clearModeLastLocations();
  });

  it("asks for the backfill once per session when signed in", () => {
    const first = render(<ModeDock />);
    first.rerender(<ModeDock />);
    first.unmount();
    render(<ModeDock />);

    expect(mocks.ensureInMemoryBackfill).toHaveBeenCalledTimes(1);
    expect(mocks.ensureInMemoryBackfill).toHaveBeenCalledWith({
      now: expect.any(Number) as number,
    });
    expect(mocks.applyLeftoverHeldAttempts).toHaveBeenCalledTimes(1);
    expect(mocks.applyLeftoverHeldAttempts).toHaveBeenCalledWith({});
  });

  it("waits until the user is signed in", () => {
    mocks.isAuthenticated = false;
    const { rerender } = render(<ModeDock />);
    expect(mocks.ensureInMemoryBackfill).not.toHaveBeenCalled();
    expect(mocks.applyLeftoverHeldAttempts).not.toHaveBeenCalled();

    mocks.isAuthenticated = true;
    rerender(<ModeDock />);
    expect(mocks.ensureInMemoryBackfill).toHaveBeenCalledTimes(1);
    expect(mocks.applyLeftoverHeldAttempts).toHaveBeenCalledTimes(1);
  });

  it("asks again for the next account after signing out", () => {
    const { rerender } = render(<ModeDock />);
    expect(mocks.ensureInMemoryBackfill).toHaveBeenCalledTimes(1);

    mocks.isAuthenticated = false;
    rerender(<ModeDock />);
    mocks.isAuthenticated = true;
    rerender(<ModeDock />);
    expect(mocks.ensureInMemoryBackfill).toHaveBeenCalledTimes(2);
    expect(mocks.applyLeftoverHeldAttempts).toHaveBeenCalledTimes(2);
  });
});
