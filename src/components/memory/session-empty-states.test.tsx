import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TodayGoal } from "@/hooks/use-today-model";
import { DAY_MS } from "@/lib/memory-scheduler";
import { convexMock } from "@/test/convex-mock";
import { inMemoryVerse, todayModel } from "@/test/fixtures";

import { api } from "../../../convex/_generated/api";
import {
  AllLearnEmptyState,
  LearnEmptyState,
  PracticeEmptyState,
  ReviewEmptyState,
} from "./session-empty-states";

// Tue Oct 13 2026, 09:00 in Los Angeles.
const NOW = Date.UTC(2026, 9, 13, 16, 0);

vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

const listInMemory = convexMock.query(api.verseMemory.listInMemory);
const today = convexMock.query(api.memoryHome.today);

/** Jude, whose next session or review is at `nextDueAt`. */
function withPassage(status: "building" | "reviewing", nextDueAt: number) {
  const goal = {
    kind: "passage",
    packId: "jude",
    title: "Jude",
    status,
    hasWorkToday: false,
    nextDueAt,
  } as unknown as TodayGoal;
  today.mockReturnValue(todayModel({ goals: [goal] }));
}

const EXIT = { onExit: vi.fn(), backLabel: "Back", exitHref: "/memory" };

beforeEach(() => {
  today.mockReturnValue(todayModel());
});

function memorized(dueAt: number) {
  return inMemoryVerse("John", 3, 16, {
    status: "reviewing",
    learnStage: 3,
    dueAt,
  });
}

describe("ReviewEmptyState", () => {
  it("names the next review day and goes back to Today", async () => {
    listInMemory.mockReturnValue([
      memorized(NOW + 3 * DAY_MS),
      memorized(NOW + 2 * DAY_MS),
    ]);
    const onExit = vi.fn();
    render(
      <ReviewEmptyState
        now={NOW}
        onExit={onExit}
        backLabel="Back to Memory"
        exitHref="/memory"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "All caught up" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your next review is Thursday."),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("link", { name: "Go to Memory" }),
    ).not.toBeInTheDocument();
  });

  it("offers Today beside Back when Back leaves Memory", async () => {
    listInMemory.mockReturnValue([memorized(NOW + 2 * DAY_MS)]);
    const onExit = vi.fn();
    render(
      <ReviewEmptyState
        now={NOW}
        onExit={onExit}
        backLabel="Back to John 3"
        exitHref="/passage/John-3"
      />,
    );

    expect(screen.getByRole("link", { name: "Go to Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Back to John 3" }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("counts a memorized passage's next review", () => {
    listInMemory.mockReturnValue([memorized(NOW + 3 * DAY_MS)]);
    withPassage("reviewing", NOW + DAY_MS);
    render(<ReviewEmptyState now={NOW} {...EXIT} />);
    expect(
      screen.getByText("Your next review is tomorrow."),
    ).toBeInTheDocument();
  });

  it("doesn't take a passage still being learned for a review", () => {
    listInMemory.mockReturnValue([]);
    withPassage("building", NOW + DAY_MS);
    render(<ReviewEmptyState now={NOW} {...EXIT} />);
    expect(
      screen.getByRole("heading", { name: "Nothing to review yet" }),
    ).toBeInTheDocument();
  });

  it("says there is nothing to review before anything is memorized", () => {
    listInMemory.mockReturnValue([]);
    render(
      <ReviewEmptyState
        now={NOW}
        onExit={vi.fn()}
        backLabel="Back to Memory"
        exitHref="/memory"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Nothing to review yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Your next review/)).not.toBeInTheDocument();
  });
});

describe("PracticeEmptyState", () => {
  const NOTHING_DUE = { count: 0, reviewHref: "/memory/review" };

  it("explains when practice opens", () => {
    render(
      <PracticeEmptyState
        dueInReview={NOTHING_DUE}
        onExit={vi.fn()}
        backLabel="Back to Memory"
        exitHref="/memory"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Nothing to practice yet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Practice opens once you've memorized your first verse.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to Memory" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Go to Memory" }),
    ).not.toBeInTheDocument();
  });

  it("offers Today beside Back when Back leaves Memory", () => {
    render(
      <PracticeEmptyState
        dueInReview={NOTHING_DUE}
        onExit={vi.fn()}
        backLabel="Back to John 3"
        exitHref="/passage/John-3"
      />,
    );

    expect(
      screen.getByRole("button", { name: "Back to John 3" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
  });
});

describe("AllLearnEmptyState", () => {
  it("names the next session on a passage being learned", () => {
    listInMemory.mockReturnValue([]);
    withPassage("building", NOW + DAY_MS);
    render(<AllLearnEmptyState now={NOW} {...EXIT} />);
    expect(
      screen.getByText("Your next session on Jude is tomorrow."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Start something new" }),
    ).not.toBeInTheDocument();
  });

  it("offers something new when only a review is ahead", () => {
    listInMemory.mockReturnValue([]);
    withPassage("reviewing", NOW + DAY_MS);
    render(<AllLearnEmptyState now={NOW} {...EXIT} />);
    expect(
      screen.getByRole("link", { name: "Start something new" }),
    ).toBeInTheDocument();
  });
});

describe("LearnEmptyState", () => {
  it("offers Today beside Back after a verse opened from the reader", () => {
    render(
      <LearnEmptyState
        verses={[
          {
            status: "learning",
            learnStage: 1,
            dueAt: NOW + DAY_MS,
            lastReviewedAt: NOW,
          },
        ]}
        now={NOW}
        onExit={vi.fn()}
        backLabel="Back to John 3"
        exitHref="/passage/John-3"
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Nothing new today" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to John 3" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
  });

  it("lets Start something new stand in for Today", () => {
    render(
      <LearnEmptyState
        verses={[]}
        now={NOW}
        onExit={vi.fn()}
        backLabel="Back to John 3"
        exitHref="/passage/John-3"
      />,
    );

    expect(
      screen.getByRole("link", { name: "Start something new" }),
    ).toHaveAttribute("href", "/memory");
    expect(
      screen.queryByRole("link", { name: "Go to Memory" }),
    ).not.toBeInTheDocument();
  });
});
