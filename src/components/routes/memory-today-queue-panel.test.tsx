import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock, LOADING } from "@/test/convex-mock";
import {
  duePassage,
  dueVerse,
  inMemoryVerse,
  memoryStats,
  passageView,
} from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { DAY_MS } from "@/lib/memory-scheduler";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { verseRefKey } from "../../../shared/verse-ref-key";
import type { EsvChapterData } from "../../../shared/esv-api";
import { MemoryTodayPage } from "./memory-today-page";

const NOW = Date.UTC(2026, 9, 12, 18);

type TodaySearch = {
  item?: string;
  return?: string;
};

const { search, navigate } = vi.hoisted(() => {
  const search: { current: TodaySearch } = { current: { return: "/memory" } };
  return { search, navigate: vi.fn() };
});

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/routes/memory/today", () => ({
  Route: { useSearch: () => search.current },
}));

vi.mock("@/hooks/use-memory-back", () => ({
  useMemoryExit: () => ({
    go: vi.fn(),
    href: "/memory",
    label: "Back to Memory",
    name: "Memory",
  }),
}));

vi.mock("@/hooks/use-live-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-live-now")>()),
  useLiveNow: () => NOW,
  getSessionNow: () => NOW,
}));

vi.mock("@/hooks/use-apply-leftover-held-attempts", () => ({
  useLeftoverHeldAttemptsReady: () => true,
  useApplyLeftoverHeldAttempts: () => {},
  resetApplyLeftoverHeldAttemptsForTests: () => {},
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory", state: {} }),
}));

vi.mock("@/components/memory/passage/passage-session", () => ({
  PassageSession: ({
    packName,
    aside,
  }: {
    packName: string;
    aside?: ReactNode;
  }) => (
    <div data-testid="passage-session">
      <h1>{packName}</h1>
      {aside}
    </div>
  ),
}));

function chapter(
  canonical: string,
  number: number,
  text: string,
): EsvChapterData {
  return { canonical, copyright: "test", verses: [{ number, text }] };
}

const LEARNING = { status: "learning", learnStage: 1, dueAt: NOW } as const;
const DUE = { dueAt: NOW - 1000 };

function queueRow(label: string): HTMLElement {
  const rail = screen.getByRole("region", { name: "Today's queue" });
  const row = within(rail).getByText(label).closest("li");
  expect(row).not.toBeNull();
  return row as HTMLElement;
}

function railRefs(pattern: RegExp): string[] {
  const rail = screen.getByRole("region", { name: "Today's queue" });
  return [...rail.querySelectorAll("li")]
    .map((row) => row.textContent?.match(pattern)?.[0])
    .filter((text): text is string => text !== undefined);
}

function setToday() {
  convexMock
    .query(api.passageMemory.dueForLearning)
    .mockReturnValue([duePassage("psalm16", "Psalm 16", NOW - 10)]);
  convexMock
    .query(api.verseMemory.learnQueue)
    .mockReturnValue([
      inMemoryVerse("Genesis", 1, 1, LEARNING),
      inMemoryVerse("Psalms", 8, 2, LEARNING),
      inMemoryVerse("Luke", 9, 23, LEARNING),
    ]);
  convexMock
    .query(api.verseMemory.dueQueue)
    .mockReturnValue([
      dueVerse("Isaiah", 40, 31, DUE),
      dueVerse("Matthew", 6, 33, DUE),
      dueVerse("John", 11, 35, DUE),
    ]);
  convexMock.query(api.verseMemory.memoryStats).mockReturnValue(
    memoryStats({
      learning: 3,
      reviewing: 3,
      total: 6,
      due: 3,
      learningDue: 3,
    }),
  );
  convexMock
    .query(api.passageMemory.getForPack)
    .mockReturnValue(passageView([]));
  convexMock.query(api.verseMemory.verseDetail).mockReturnValue(LOADING);
  convexMock.query(api.savedVerses.listRecordingIds).mockReturnValue([]);
}

describe("Memory Today queue panel", () => {
  beforeEach(() => {
    localStorage.clear();
    navigate.mockReset();
    search.current = { return: "/memory" };
    convexMock
      .action(api.esv.getPassage)
      .mockImplementation(({ query }) =>
        Promise.resolve(
          query === "Genesis 1"
            ? chapter("Genesis 1", 1, "In the beginning, God created.")
            : query === "Psalm 8"
              ? chapter("Psalm 8", 2, "Out of the mouth of babies.")
              : query === "Luke 9"
                ? chapter("Luke 9", 23, "If anyone would come after me.")
                : query === "Isaiah 40"
                  ? chapter("Isaiah 40", 31, "They who wait for the Lord.")
                  : query === "Matthew 6"
                    ? chapter("Matthew 6", 33, "Seek first the kingdom.")
                    : chapter("John 11", 35, "Jesus wept."),
        ),
      );
    setToday();
  });

  it("keeps the grouped Today queue when a verse opens from the queue", async () => {
    renderWithProviders(<MemoryTodayPage />);

    expect(screen.getByTestId("passage-session")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Go to Genesis 1:1" }),
    );

    await waitFor(() => {
      expect(screen.getByText("Learning")).toBeInTheDocument();
      expect(queueRow("Genesis 1:1")).toHaveAttribute("data-state", "current");
    });

    const rail = screen.getByRole("region", { name: "Today's queue" });
    expect(within(rail).getByText("Passages")).toBeInTheDocument();
    expect(within(rail).getByText("Verses to learn")).toBeInTheDocument();
    expect(within(rail).getByText("Reviews")).toBeInTheDocument();
    expect(
      screen.getByRole("radiogroup", { name: "Order" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "In order" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
    expect(screen.queryByRole("group", { name: /learning order/ })).toBeNull();
    expect(screen.queryByText("Progress")).toBeNull();
    expect(
      screen.queryByText(
        "Scripture order. Verses from the same chapter stay together.",
      ),
    ).toBeNull();
  });

  it.each([
    { jump: "another review", target: "Go to Matthew 6:33" },
    { jump: "another part of the day", target: "Go to Genesis 1:1" },
  ])("counts a held miss before a queue jump to $jump", async ({ target }) => {
    const heldId = "held" as Id<"heldVerseAttempts">;
    const locked = {
      status: "reviewing" as const,
      learnStage: 3,
      stageReps: 0,
      ease: 2.3,
      intervalDays: 1,
      dueAt: NOW + DAY_MS,
      consecutiveCorrect: 0,
      lapses: 0,
      earlyReviewApplied: false,
    };
    convexMock
      .mutation(api.verseMemory.holdAttempt)
      .mockResolvedValue({ heldId });
    const applyHeld = convexMock
      .mutation(api.verseMemory.applyHeldAttempt)
      .mockResolvedValue({ applied: true, schedule: locked });
    search.current = {
      return: "/memory",
      item: verseRefKey({
        book: "Isaiah",
        chapter: 40,
        startVerse: 31,
        endVerse: 31,
      }),
    };
    renderWithProviders(<MemoryTodayPage />);

    await userEvent.type(await screen.findByLabelText("Your verse"), "They");
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await screen.findByRole("button", { name: /refresher/i });
    await userEvent.click(screen.getByRole("button", { name: target }));

    await waitFor(() => {
      expect(queueRow("Isaiah 40:31")).toHaveAttribute("data-state", "done");
      expect(queueRow(target.replace("Go to ", ""))).toHaveAttribute(
        "data-state",
        "current",
      );
    });
    expect(applyHeld).toHaveBeenCalledTimes(1);
    expect(applyHeld).toHaveBeenCalledWith({ heldId });
  });

  it("keeps Reviews in Scripture order and the switch on the session's per-group setting", async () => {
    search.current = {
      return: "/memory",
      item: verseRefKey({
        book: "Psalms",
        chapter: 8,
        startVerse: 2,
        endVerse: 2,
      }),
    };
    renderWithProviders(<MemoryTodayPage />);

    await waitFor(() => {
      expect(screen.getByText("Learning")).toBeInTheDocument();
      expect(queueRow("Psalm 8:2")).toHaveAttribute("data-state", "current");
    });

    await userEvent.click(screen.getByRole("radio", { name: "Shuffle" }));
    const shuffled = railRefs(/Genesis 1:1|Psalm 8:2|Luke 9:23/);
    expect(shuffled[0]).toBe("Psalm 8:2");

    await userEvent.click(
      screen.getByRole("button", { name: "Go to Reviews" }),
    );
    await waitFor(() => {
      expect(screen.getByText("Review")).toBeInTheDocument();
      expect(queueRow("Isaiah 40:31")).toHaveAttribute("data-state", "current");
    });
    expect(railRefs(/Isaiah 40:31|Matthew 6:33|John 11:35/)).toEqual([
      "Isaiah 40:31",
      "Matthew 6:33",
      "John 11:35",
    ]);
    expect(screen.getByRole("radio", { name: "In order" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Go to Verses to learn" }),
    );
    await waitFor(() => {
      expect(screen.getByText("Learning")).toBeInTheDocument();
      expect(queueRow("Psalm 8:2")).toHaveAttribute("data-state", "current");
    });
    expect(screen.getByRole("radio", { name: "Shuffle" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(railRefs(/Genesis 1:1|Psalm 8:2|Luke 9:23/)).toEqual(shuffled);
  });
});
