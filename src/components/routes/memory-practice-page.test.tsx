import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SUMMARY_REFRESH_BACK_LABEL } from "@/lib/memory-copy";
import { DAY_MS } from "@/lib/memory-scheduler";
import type { DueInReview } from "@/lib/memory-session";
import { convexMock } from "@/test/convex-mock";
import { inMemoryVerse, memoryStats } from "@/test/fixtures";

import { MemoryAllSessionPage } from "./memory-practice-page";
import { api } from "../../../convex/_generated/api";

const { exitGo, exitGoWith, history, leftovers } = vi.hoisted(() => ({
  exitGo: vi.fn(),
  exitGoWith: vi.fn(),
  history: { state: {}, back: vi.fn() },
  leftovers: { ready: true },
}));

vi.mock("@/hooks/use-apply-leftover-held-attempts", () => ({
  useLeftoverHeldAttemptsReady: () => leftovers.ready,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/practice", state: history.state }),
  useRouter: () => ({ history: { back: history.back } }),
}));

vi.mock("@/hooks/use-memory-back", () => ({
  useMemoryExit: () => ({
    go: exitGo,
    goWith: exitGoWith,
    href: "/memory",
    label: "Back to Memory",
    name: "Memory",
  }),
}));

vi.mock("@/hooks/use-live-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-live-now")>()),
  useLiveNow: () => 1_700_000_000_000,
}));

vi.mock("@/components/memory/practice/memory-session-runner", () => ({
  MemorySessionRunner: ({
    verses,
    scopeLabel,
    onExit,
    backLabel,
    hasMemorized,
    dueInReview,
    emptyState,
  }: {
    onExit: () => void;
    backLabel: string;
    hasMemorized: boolean;
    dueInReview?: DueInReview;
    emptyState: ReactNode;
    verses: ReadonlyArray<{
      reference: {
        book: string;
        chapter: number;
        startVerse: number;
        endVerse: number;
      };
    }>;
    scopeLabel: string;
  }) => (
    <div>
      <h1>{scopeLabel}</h1>
      <p>{verses.length} verses</p>
      <p>{backLabel}</p>
      <p>{hasMemorized ? "Something memorized" : "Nothing memorized"}</p>
      <p>
        {dueInReview
          ? `${dueInReview.count} due at ${dueInReview.reviewHref}`
          : "No due count"}
      </p>
      {verses.length === 0 ? emptyState : null}
      <button type="button" onClick={() => onExit()}>
        Leave
      </button>
    </div>
  ),
}));

const listInMemory = convexMock.query(api.verseMemory.listInMemory);
const getInMemory = convexMock.query(api.verseMemory.getInMemory);
const getMemoryStats = convexMock.query(api.verseMemory.memoryStats);

/** `useLiveNow` in these tests. */
const NOW = 1_700_000_000_000;

/** Memorized, and not due yet. */
const inReview = {
  status: "reviewing" as const,
  learnStage: 3,
  intervalDays: 1,
  dueAt: NOW + DAY_MS,
  consecutiveCorrect: 2,
};
const psalm46 = inMemoryVerse("Psalms", 46, 10, inReview);
const john316 = inMemoryVerse("John", 3, 16, inReview);
const romans828 = inMemoryVerse("Romans", 8, 28, {
  ...inReview,
  status: "learning",
  learnStage: 1,
});
const exodus19 = inMemoryVerse("Exodus", 19, [4, 6], {
  dueAt: 1,
  consecutiveCorrect: 2,
});

describe("MemoryAllSessionPage", () => {
  beforeEach(() => {
    listInMemory.mockReturnValue([psalm46, john316]);
    getInMemory.mockReturnValue(psalm46);
  });

  it.each([
    { scope: "all verses", search: {}, title: "All learned verses" },
    {
      scope: "one verse",
      search: { book: "Psalms", chapter: 46, startVerse: 10, endVerse: 10 },
      title: "Psalm 46:10",
    },
  ])(
    "reads $scope only after leftover held misses are applied",
    ({ search, title }) => {
      leftovers.ready = false;
      const { rerender } = render(
        <MemoryAllSessionPage kind="practice" search={search} />,
      );
      expect(listInMemory).not.toHaveBeenCalled();
      expect(getInMemory).not.toHaveBeenCalled();

      leftovers.ready = true;
      rerender(<MemoryAllSessionPage kind="practice" search={search} />);
      expect(screen.getByText(title)).toBeInTheDocument();
    },
  );

  it("loads one in-Memory verse for a scoped practice URL", () => {
    render(
      <MemoryAllSessionPage
        kind="practice"
        search={{
          book: "Psalms",
          chapter: 46,
          startVerse: 10,
          endVerse: 10,
        }}
      />,
    );

    expect(listInMemory).not.toHaveBeenCalled();
    expect(getMemoryStats).not.toHaveBeenCalled();
    expect(getInMemory).toHaveBeenLastCalledWith({
      book: "Psalms",
      chapter: 46,
      startVerse: 10,
      endVerse: 10,
    });
    expect(screen.getByText("Psalm 46:10")).toBeInTheDocument();
    expect(screen.getByText("1 verses")).toBeInTheDocument();
  });

  it.each([
    { stats: memoryStats({ reviewing: 1 }), shown: "Something memorized" },
    { stats: memoryStats({ mastered: 1 }), shown: "Something memorized" },
    { stats: memoryStats({ learning: 1 }), shown: "Nothing memorized" },
  ])("starts an Up-next verse from a scoped learn URL ($shown)", (example) => {
    getInMemory.mockReturnValue(exodus19);
    getMemoryStats.mockReturnValue(example.stats);

    render(
      <MemoryAllSessionPage
        kind="learning"
        search={{
          book: "Exodus",
          chapter: 19,
          startVerse: 4,
          endVerse: 6,
        }}
      />,
    );

    expect(listInMemory).not.toHaveBeenCalled();
    expect(getInMemory).toHaveBeenLastCalledWith({
      book: "Exodus",
      chapter: 19,
      startVerse: 4,
      endVerse: 6,
    });
    expect(screen.getByText("Exodus 19:4-6")).toBeInTheDocument();
    expect(screen.getByText("1 verses")).toBeInTheDocument();
    expect(screen.getByText(example.shown)).toBeInTheDocument();
  });

  it("shows nothing for a scoped URL whose verse is not in Memory", () => {
    getInMemory.mockReturnValue(null);

    render(
      <MemoryAllSessionPage
        kind="practice"
        search={{
          book: "Psalms",
          chapter: 46,
          startVerse: 10,
          endVerse: 10,
        }}
      />,
    );

    expect(screen.getByText("0 verses")).toBeInTheDocument();
  });

  it("opens Practice more on a locked Learning verse every time its URL loads, and never an open one (M8, M5)", () => {
    const now = 1_700_000_000_000;
    const lockedRomans = {
      ...romans828,
      memory: {
        ...romans828.memory,
        learnStage: 2,
        dueAt: now + 12 * 60 * 60 * 1000,
        lastReviewedAt: now - 60_000,
      },
    };
    const search = {
      book: "Romans",
      chapter: 8,
      startVerse: 28,
      endVerse: 28,
    };
    getInMemory.mockReturnValue(lockedRomans);

    // A reload mounts the page again; nothing was recorded, so it opens again.
    for (let load = 0; load < 2; load += 1) {
      const { unmount } = render(
        <MemoryAllSessionPage kind="practice" search={search} />,
      );
      expect(screen.getByText("1 verses")).toBeInTheDocument();
      unmount();
    }

    getInMemory.mockReturnValue({
      ...romans828,
      memory: { ...romans828.memory, learnStage: 2, dueAt: now - 1000 },
    });
    render(<MemoryAllSessionPage kind="practice" search={search} />);
    expect(screen.getByText("0 verses")).toBeInTheDocument();
  });

  it("snapshots the in-Memory verses for unscoped practice", () => {
    listInMemory.mockReturnValue([psalm46, john316, romans828]);
    render(<MemoryAllSessionPage kind="practice" search={{}} />);

    expect(getInMemory).not.toHaveBeenCalled();
    expect(listInMemory).toHaveBeenLastCalledWith({});
    expect(screen.getByText("All learned verses")).toBeInTheDocument();
    expect(screen.getByText("2 verses")).toBeInTheDocument();
  });

  const dueJohn316 = inMemoryVerse("John", 3, 16, { ...inReview, dueAt: NOW });

  it("leaves due verses out of practice, and says where they are", () => {
    listInMemory.mockReturnValue([psalm46, dueJohn316, romans828]);
    render(
      <MemoryAllSessionPage kind="practice" search={{ return: "/memory" }} />,
    );

    expect(screen.getByText("1 verses")).toBeInTheDocument();
    expect(
      screen.getByText("1 due at /memory/review?return=%2Fmemory"),
    ).toBeInTheDocument();
  });

  it("offers Review when every memorized verse is due", () => {
    listInMemory.mockReturnValue([dueJohn316, romans828]);
    render(<MemoryAllSessionPage kind="practice" search={{}} />);

    expect(screen.getByText("0 verses")).toBeInTheDocument();
    expect(
      screen.getByText("1 verse is due, so it's in Review."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/memory/review",
    );
  });

  it("sends one due verse's practice URL to that verse's review", () => {
    getInMemory.mockReturnValue(dueJohn316);
    render(
      <MemoryAllSessionPage
        kind="practice"
        search={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
      />,
    );

    expect(
      screen.getByText("John 3:16 is due, so it's in Review."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/memory/review?book=John&chapter=3&startVerse=16&endVerse=16",
    );
  });
});

describe("MemoryAllSessionPage ••• Refresh return", () => {
  beforeEach(() => {
    exitGo.mockReset();
    exitGoWith.mockReset();
    history.back.mockReset();
    history.state = {};
    getInMemory.mockReturnValue(psalm46);
  });

  const scope = { book: "Psalms", chapter: 46, startVerse: 10, endVerse: 10 };

  it("leaves a refresh naming its verse, so the origin ••• gets focus", () => {
    render(
      <MemoryAllSessionPage
        kind="practice"
        search={{ ...scope, refresh: true }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(exitGoWith).toHaveBeenCalledWith({
      refreshedVerse: "Psalms|46|10|10",
    });
    expect(exitGo).not.toHaveBeenCalled();
  });

  it("leaves an ordinary session plainly", () => {
    render(<MemoryAllSessionPage kind="practice" search={scope} />);
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(exitGo).toHaveBeenCalledTimes(1);
    expect(exitGoWith).not.toHaveBeenCalled();
  });

  it("goes back to the summary a summary Refresh started from (S9)", () => {
    history.state = { summaryRefresh: true };
    render(
      <MemoryAllSessionPage
        kind="practice"
        search={{ ...scope, refresh: true }}
      />,
    );
    expect(screen.getByText(SUMMARY_REFRESH_BACK_LABEL)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(history.back).toHaveBeenCalledTimes(1);
    expect(exitGoWith).not.toHaveBeenCalled();
    expect(exitGo).not.toHaveBeenCalled();
  });

  it("ignores the summary flag outside a Refresh", () => {
    history.state = { summaryRefresh: true };
    render(<MemoryAllSessionPage kind="practice" search={scope} />);
    expect(screen.getByText("Back to Memory")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(exitGo).toHaveBeenCalledTimes(1);
    expect(history.back).not.toHaveBeenCalled();
  });
});
