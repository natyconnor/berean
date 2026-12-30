import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DAY_MS, MIN_LEARNING_LOCK_MS } from "@/lib/memory-scheduler";
import { convexMock, LOADING, pageOf } from "@/test/convex-mock";
import { todayModel } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MemoryLibrary } from "./memory-library";

// Tue Oct 13 2026, 09:00 in Los Angeles.
const NOW = Date.UTC(2026, 9, 13, 16, 0);

const mocks = vi.hoisted(() => ({ openSheet: vi.fn() }));

const listLibrary = convexMock.query(api.verseMemory.listLibrary);
const today = convexMock.query(api.memoryHome.today);
const lastLibraryArgs = () =>
  convexMock.lastQueryArgs(api.verseMemory.listLibrary);

vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

vi.mock("./learn-verse-dialog", () => ({
  LearnVerseDialog: ({
    open,
    onPick,
  }: {
    open: boolean;
    onPick: (span: {
      book: string;
      chapter: number;
      startVerse: number;
      endVerse: number;
    }) => void;
  }) =>
    open ? (
      <button
        type="button"
        onClick={() =>
          onPick({ book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 })
        }
      >
        Pick Romans 8:28
      </button>
    ) : null,
}));

vi.mock("./memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: mocks.openSheet }),
}));

function row(
  verse: number,
  status: "new" | "learning" | "reviewing" | "mastered",
  extra: {
    learnStage?: number;
    dueAt?: number;
    lastReviewedAt?: number;
    packs?: { packId: Id<"packs">; name: string; kind: "pack" | "passage" }[];
  } = {},
) {
  return {
    verseMemoryId: `vm_${verse}` as Id<"verseMemory">,
    verseRefId: `vr_${verse}` as Id<"verseRefs">,
    book: "Psalms",
    chapter: 23,
    startVerse: verse,
    endVerse: verse,
    status,
    learnStage: extra.learnStage ?? 3,
    ease: 2.3,
    intervalDays: 4,
    dueAt: extra.dueAt ?? NOW,
    lapses: 0,
    lastReviewedAt: extra.lastReviewedAt,
    packs: extra.packs ?? [],
  };
}

function renderLibrary() {
  const handlers = {
    onOpenVerse: vi.fn(),
    onLearnVerse: vi.fn(),
    onReviewVerse: vi.fn(),
    onPracticeVerse: vi.fn(),
  };
  renderWithProviders(
    <MemoryLibrary
      now={NOW}
      returnTo="/memory/verses"
      search=""
      {...handlers}
    />,
  );
  return handlers;
}

beforeEach(() => {
  listLibrary.mockReturnValue(pageOf([]));
  today.mockReturnValue(LOADING);
});

describe("MemoryLibrary filters", () => {
  beforeEach(() => {
    mocks.openSheet.mockReset();
  });

  it("memorizes a picked verse through the Memorize sheet", async () => {
    renderLibrary();

    const trigger = screen.getAllByRole("button", {
      name: "Memorize a verse",
    })[0];
    if (!trigger) throw new Error("missing Memorize a verse");
    await userEvent.click(trigger);
    await userEvent.click(
      screen.getByRole("button", { name: "Pick Romans 8:28" }),
    );

    expect(mocks.openSheet).toHaveBeenCalledWith(
      {
        kind: "spans",
        spans: [{ book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 }],
      },
      { returnFocusTo: trigger },
    );
  });

  it("opens on All, then offers Due today, Learning, Memorized, and Mastered", () => {
    renderLibrary();

    const filters = screen.getByRole("group", { name: "Filter verses" });
    expect(
      [...filters.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["All", "Due today", "Learning", "Memorized", "Mastered"]);
    expect(screen.queryByText("Not started")).not.toBeInTheDocument();
    expect(lastLibraryArgs()).toEqual({ view: "all" });
  });

  it("reads the Due today view with today's clock", async () => {
    renderLibrary();

    await userEvent.click(screen.getByRole("button", { name: "Due today" }));
    expect(lastLibraryArgs()).toEqual({ view: "due", now: NOW });
  });

  it("says nothing is due today, with no extra button", async () => {
    renderLibrary();
    await userEvent.click(screen.getByRole("button", { name: "Due today" }));

    expect(screen.getByText("You're all caught up.")).toBeInTheDocument();
    expect(screen.getByText("Nothing due today.")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Memorize a verse" }),
    ).toHaveLength(1);
  });

  it("points to Today when a passage is still due but no verse is", async () => {
    today.mockReturnValue(
      todayModel({
        counts: { learningVerses: 0, passageSessions: 1, reviews: 1 },
        doneToday: { learningSteps: 0, reviews: 6 },
      }),
    );
    renderLibrary();
    await userEvent.click(screen.getByRole("button", { name: "Due today" }));

    expect(screen.queryByText(/all caught up/)).not.toBeInTheDocument();
    expect(screen.getByText("1 to learn · 1 to review")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Do all 2 · / })).toHaveAttribute(
      "href",
      "/memory/today?return=%2Fmemory%2Fverses",
    );
  });

  it("celebrates today's work once everything due is done, and can show all", async () => {
    today.mockReturnValue(
      todayModel({
        doneToday: { learningSteps: 11, reviews: 6 },
        nextReviewAt: NOW + DAY_MS,
      }),
    );
    renderLibrary();
    await userEvent.click(screen.getByRole("button", { name: "Due today" }));

    expect(
      screen.getByText("Nice work. You're all caught up."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "11 learning steps and 6 reviews done today. Next review tomorrow.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Show all your verses" }),
    );
    expect(lastLibraryArgs()).toEqual({ view: "all" });
  });

  it.each([
    [
      "Memorized",
      "memorized",
      "Verses show up here once they finish learning.",
    ],
    [
      "Mastered",
      "mastered",
      "Nothing mastered yet. Mastery comes after about 2 months of short reviews.",
    ],
  ])("reads the %s view", async (label, view, emptyCopy) => {
    renderLibrary();

    await userEvent.click(screen.getByRole("button", { name: label }));

    expect(lastLibraryArgs()).toEqual({ view });
    expect(screen.getByRole("button", { name: label })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText(emptyCopy)).toBeInTheDocument();
  });

  it("points an empty Learning view at Memorize a verse", async () => {
    renderLibrary();

    await userEvent.click(screen.getByRole("button", { name: "Learning" }));

    expect(
      screen.getByText("Nothing in progress. Memorize a verse to start."),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Memorize a verse" }),
    ).toHaveLength(2);
  });
});

describe("MemoryLibrary rows", () => {
  it("shows status, next step, and a Today chip, with one quiet action", async () => {
    listLibrary.mockReturnValue(
      pageOf([
        row(1, "learning", { learnStage: 2 }),
        row(2, "reviewing"),
        row(3, "learning", {
          learnStage: 1,
          dueAt: NOW + MIN_LEARNING_LOCK_MS,
          lastReviewedAt: NOW,
        }),
        row(4, "mastered", { dueAt: NOW + 2 * DAY_MS }),
      ]),
    );
    const handlers = renderLibrary();

    const [learning, due, waiting, mastered] = screen.getAllByRole("listitem");
    if (!learning || !due || !waiting || !mastered) {
      throw new Error("missing rows");
    }

    expect(learning).toHaveTextContent("Psalm 23:1");
    expect(within(learning).getByText("Learning")).toBeInTheDocument();
    expect(within(learning).getByText("Today")).toBeInTheDocument();
    expect(
      within(learning).getByText("Fill in the blanks"),
    ).toBeInTheDocument();

    expect(within(due).getByText("Memorized")).toBeInTheDocument();
    expect(within(due).getByText("Review due today")).toBeInTheDocument();
    await userEvent.click(
      within(due).getByRole("button", { name: "Review Psalm 23:2" }),
    );
    expect(handlers.onReviewVerse).toHaveBeenCalledTimes(1);

    expect(within(waiting).queryByText("Today")).not.toBeInTheDocument();
    expect(
      within(waiting).getByText("Later today you'll fill in the blanks."),
    ).toBeInTheDocument();
    await userEvent.click(
      within(waiting).getByRole("button", {
        name: "Practice more Psalm 23:3",
      }),
    );
    expect(handlers.onPracticeVerse).toHaveBeenCalledTimes(1);

    expect(within(mastered).getByText("Mastered")).toBeInTheDocument();
    expect(within(mastered).getByText("Next review Thu")).toBeInTheDocument();
    expect(
      within(mastered).getByRole("button", { name: "Practice Psalm 23:4" }),
    ).toBeInTheDocument();

    await userEvent.click(
      within(learning).getByRole("button", { name: /^Psalm 23:1/ }),
    );
    expect(handlers.onOpenVerse).toHaveBeenCalledWith("vr_1");
  });

  it("does everything due today in one session", async () => {
    listLibrary.mockReturnValue(
      pageOf([row(1, "learning", { learnStage: 2 }), row(2, "reviewing")]),
    );
    today.mockReturnValue(
      todayModel({
        counts: { learningVerses: 1, passageSessions: 0, reviews: 1 },
      }),
    );
    renderLibrary();
    await userEvent.click(screen.getByRole("button", { name: "Due today" }));

    expect(
      screen.getByRole("link", { name: "Do all 2 · about 4 min" }),
    ).toHaveAttribute("href", "/memory/today?return=%2Fmemory%2Fverses");
  });

  it("says Review all when only reviews are due", async () => {
    listLibrary.mockReturnValue(
      pageOf([row(2, "reviewing"), row(5, "reviewing")]),
    );
    today.mockReturnValue(
      todayModel({
        counts: { learningVerses: 0, passageSessions: 0, reviews: 2 },
      }),
    );
    renderLibrary();
    await userEvent.click(screen.getByRole("button", { name: "Due today" }));

    expect(
      screen.getByRole("link", { name: /^Review all 2 · about \d+ min$/ }),
    ).toHaveAttribute("href", "/memory/today?return=%2Fmemory%2Fverses");
  });

  it("keeps the bulk button to the Due today filter", async () => {
    listLibrary.mockReturnValue(pageOf([row(2, "reviewing")]));
    today.mockReturnValue(
      todayModel({
        counts: { learningVerses: 0, passageSessions: 0, reviews: 1 },
      }),
    );
    renderLibrary();

    await userEvent.click(screen.getByRole("button", { name: "Due today" }));
    expect(
      screen.getByRole("link", { name: /Review all/ }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(
      screen.queryByRole("link", { name: /Review all/ }),
    ).not.toBeInTheDocument();
  });

  it("names the first pack a verse is in and counts the rest", () => {
    const mix = "mix" as Id<"packs">;
    const psalm23 = "psalm23" as Id<"packs">;
    listLibrary.mockReturnValue(
      pageOf([
        row(1, "reviewing", {
          packs: [
            { packId: mix, name: "Sample · Mix", kind: "pack" },
            { packId: psalm23, name: "Psalm 23", kind: "passage" },
          ],
        }),
        row(2, "reviewing"),
      ]),
    );
    renderLibrary();

    const [inPacks, onItsOwn] = screen.getAllByRole("listitem");
    if (!inPacks || !onItsOwn) throw new Error("missing rows");
    expect(inPacks).toHaveTextContent("In Sample · Mix +1");
    expect(onItsOwn).not.toHaveTextContent(/\bIn\b/);
  });
});
