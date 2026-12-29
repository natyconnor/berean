import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FunctionReturnType } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getSessionNow,
  resetSessionNowForTests,
  syncSessionNow,
} from "@/hooks/use-live-now";
import {
  dismissLearnPackForToday,
  learnDismissDayKey,
} from "@/lib/learn-dismissed-packs";
import { DAY_MS, MIN_LEARNING_LOCK_MS } from "@/lib/memory-scheduler";
import type { PassagePiece } from "@/lib/passage-pieces";
import { convexMock, LOADING } from "@/test/convex-mock";
import {
  esvChapter,
  inMemoryVerse,
  memoryStats,
  passageView,
  todayModel,
} from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";
import {
  BUDGET_EXHAUSTED_COPY,
  DONE_FOR_NOW_LABEL,
  FRONTIER_LOCKED_COPY,
  NEXT_VERSE_PROMPT_COPY,
} from "@/components/memory/passage/passage-session-model";
import type { PassageView } from "@/components/memory/passage/passage-session-types";

import { MemoryLearnPage } from "./memory-learn-page";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

const { onExitHome } = vi.hoisted(() => ({ onExitHome: vi.fn() }));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/hooks/use-memory-back", () => ({
  useMemoryExit: () => ({
    go: onExitHome,
    href: "/memory",
    label: "Back to Memory",
    name: "Memory",
  }),
}));

vi.mock("@/routes/memory/learn", () => ({
  Route: { useSearch: () => ({}) },
}));

const introduceNext = convexMock.mutation(api.passageMemory.introduceNext);

type DuePack = FunctionReturnType<
  typeof api.passageMemory.dueForLearning
>[number];

const JUDE = "Sample · Jude (building)";
const THIRD_JOHN = "Sample · 3 John (budget used)";
const PACK_JUDE = "pack_1" as Id<"packs">;
const PACK_3JOHN = "pack_3john" as Id<"packs">;

const PSALM_23_1 = "The Lord is my shepherd; I shall not want.";
const psalm23 = esvChapter("Psalm 23", [
  PSALM_23_1,
  "He makes me lie down in green pastures.",
]);

function piece(
  index: number,
  attachment: PassagePiece["attachment"],
  extra?: Partial<PassagePiece>,
): PassagePiece {
  return {
    index,
    book: "Psalms",
    chapter: 23,
    startVerse: index + 1,
    endVerse: index + 1,
    sectionIndex: 0,
    attachment,
    learnStage: extra?.learnStage ?? 0,
    stageReps: extra?.stageReps ?? 0,
    ...extra,
  };
}

/** A verse in the learn queue, open now. */
function queuedVerse(
  book: string,
  chapter: number,
  verse: number,
  status: "new" | "learning",
) {
  return inMemoryVerse(book, chapter, verse, {
    status,
    learnStage: status === "new" ? 0 : 1,
    dueAt: getSessionNow(),
  });
}

function duePack(packId: Id<"packs">, packName: string): DuePack {
  return {
    kind: "pack",
    packId,
    packName,
    dueAt: getSessionNow(),
    status: "learning",
    learnStage: 0,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 0,
    consecutiveCorrect: 0,
    lapses: 0,
    members: [],
    passageStatus: "building",
  };
}

const DEFAULT_DUE_PACKS = [
  duePack(PACK_JUDE, JUDE),
  duePack(PACK_3JOHN, THIRD_JOHN),
];

function renderLearn(
  view: PassageView,
  options?: {
    passages?: DuePack[];
    learnQueue?: ReturnType<typeof inMemoryVerse>[];
    inMemory?: ReturnType<typeof inMemoryVerse>[];
    missingPackIds?: ReadonlyArray<string>;
    stats?: ReturnType<typeof memoryStats>;
  },
) {
  convexMock
    .query(api.verseMemory.learnQueue)
    .mockReturnValue(options?.learnQueue ?? []);
  convexMock
    .query(api.verseMemory.listInMemory)
    .mockReturnValue(options?.inMemory ?? []);
  convexMock.query(api.memoryHome.today).mockReturnValue(todayModel());
  convexMock
    .query(api.verseMemory.memoryStats)
    .mockReturnValue(options?.stats ?? memoryStats());
  convexMock
    .query(api.passageMemory.dueForLearning)
    .mockReturnValue(options?.passages ?? DEFAULT_DUE_PACKS);
  convexMock
    .query(api.passageMemory.getForPack)
    .mockImplementation(({ packId }) =>
      options?.missingPackIds?.includes(packId) ? null : view,
    );

  return renderWithProviders(<MemoryLearnPage />);
}

function nextVerseView(): PassageView {
  return passageView([
    piece(0, "attached", {
      learnStage: 2,
      dueAt: getSessionNow() + DAY_MS,
    }),
    piece(1, "unreached"),
  ]);
}

describe("MemoryLearnPage", () => {
  beforeEach(() => {
    onExitHome.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    convexMock
      .action(api.esv.getChaptersBatch)
      .mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    convexMock.action(api.esv.getPassage).mockResolvedValue(psalm23);
    introduceNext.mockResolvedValue(
      passageView([piece(0, "learning"), piece(1, "unreached")], {
        addsOnDay: 1,
        remainingIntroduces: 4,
      }),
    );
  });

  it.each([
    {
      name: "next verse",
      copy: NEXT_VERSE_PROMPT_COPY,
      view: passageView([
        piece(0, "attached", {
          learnStage: 2,
          dueAt: getSessionNow() + DAY_MS,
        }),
        piece(1, "unreached"),
      ]),
    },
    {
      name: "last verse locked",
      copy: FRONTIER_LOCKED_COPY,
      view: passageView([
        piece(0, "learning", {
          learnStage: 2,
          dueAt: getSessionNow() + DAY_MS,
        }),
      ]),
    },
    {
      name: "budget reached",
      copy: BUDGET_EXHAUSTED_COPY,
      view: passageView(
        [piece(0, "solid", { learnStage: 3 }), piece(1, "unreached")],
        { remainingIntroduces: 0, addsOnDay: 5 },
      ),
    },
  ])(
    "returns home from $name instead of starting the next pack",
    async ({ copy, view }) => {
      renderLearn(view);

      expect(await screen.findByText(JUDE)).toBeInTheDocument();
      expect(screen.getByText(copy)).toBeInTheDocument();
      expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();

      await userEvent.click(
        screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
      );

      expect(onExitHome).toHaveBeenCalledTimes(1);
      expect(screen.getByText(JUDE)).toBeInTheDocument();
      expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
      expect(screen.queryByText(/Warm up/i)).not.toBeInTheDocument();
      expect(introduceNext).not.toHaveBeenCalled();
    },
  );

  it("keeps a typed answer when the session clock moves on", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const view = passageView([
        piece(0, "learning", { learnStage: 1, dueAt: getSessionNow() }),
      ]);
      renderLearn(view);
      const openedAt = getSessionNow();
      convexMock
        .query(api.passageMemory.getForPack)
        .mockImplementation(({ now }) => (now === openedAt ? view : LOADING));
      const answer = await screen.findByPlaceholderText(
        "Type what you remember",
      );
      await userEvent.type(answer, "The Lord is");

      vi.setSystemTime(Date.now() + DAY_MS);
      act(() => {
        syncSessionNow();
      });

      expect(convexMock.query(api.passageMemory.getForPack)).toHaveReturnedWith(
        LOADING,
      );
      expect(screen.getByPlaceholderText("Type what you remember")).toHaveValue(
        "The Lord is",
      );
    } finally {
      vi.useRealTimers();
      resetSessionNowForTests();
    }
  });

  it("keeps Start next verse on the current pack", async () => {
    renderLearn(nextVerseView());

    await userEvent.click(
      await screen.findByRole("button", { name: "Start Psalm 23:2" }),
    );

    await waitFor(() => {
      expect(introduceNext).toHaveBeenCalled();
    });
    expect(onExitHome).not.toHaveBeenCalled();
    expect(screen.getByText(JUDE)).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
  });

  it("returns home from the retry panel instead of starting the next pack", async () => {
    introduceNext.mockRejectedValue(new Error("ConvexError"));
    renderLearn(passageView([piece(0, "unreached"), piece(1, "unreached")]));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't start the next verse/i,
    );
    expect(screen.getByText(JUDE)).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );

    expect(onExitHome).toHaveBeenCalledTimes(1);
    expect(screen.getByText(JUDE)).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
    expect(screen.queryByText(/Warm up/i)).not.toBeInTheDocument();
    expect(introduceNext).toHaveBeenCalledTimes(1);
  });

  it("opens the next due pack on a later visit after That's enough for today", async () => {
    const first = renderLearn(nextVerseView());

    expect(await screen.findByText(JUDE)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    expect(onExitHome).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
    expect(localStorage.getItem("berean:learn-dismissed-packs")).toContain(
      PACK_JUDE,
    );
    expect(sessionStorage.getItem("berean:learn-dismissed-packs")).toBeNull();
    sessionStorage.clear();

    first.unmount();
    onExitHome.mockClear();
    renderLearn(nextVerseView());

    expect(await screen.findByText(THIRD_JOHN)).toBeInTheDocument();
    expect(screen.queryByText(JUDE)).not.toBeInTheDocument();
    expect(screen.getByText(NEXT_VERSE_PROMPT_COPY)).toBeInTheDocument();
    expect(onExitHome).not.toHaveBeenCalled();
  });

  it("opens the verse session on a later visit when the only due pack was dismissed", async () => {
    const learnQueue = [queuedVerse("John", 3, 16, "learning")];
    const passages = [duePack(PACK_JUDE, JUDE)];
    const first = renderLearn(nextVerseView(), { passages, learnQueue });

    expect(await screen.findByText(JUDE)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    first.unmount();

    renderLearn(nextVerseView(), { passages, learnQueue });

    expect(await screen.findByText("Today's learning")).toBeInTheDocument();
    expect(screen.queryByText(JUDE)).not.toBeInTheDocument();
    expect(screen.queryByText(DONE_FOR_NOW_LABEL)).not.toBeInTheDocument();
  });

  it("learns in-progress verses and pack Up-next verses from the learn queue", async () => {
    renderLearn(nextVerseView(), {
      passages: [],
      learnQueue: [
        queuedVerse("Romans", 8, 28, "learning"),
        queuedVerse("John", 3, 16, "new"),
      ],
    });

    expect(await screen.findByText("Today's learning")).toBeInTheDocument();
    expect(screen.getByText("Verse 1 of 2")).toBeInTheDocument();
    expect(screen.getAllByText("John 3:16").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Romans 8:28").length).toBeGreaterThan(0);
  });

  it.each([
    { name: "offers", stats: memoryStats({ mastered: 1 }), offered: true },
    { name: "leaves out", stats: memoryStats({ learning: 1 }), offered: false },
  ])(
    "$name Extra practice after the last step, by whether anything is memorized",
    async ({ stats, offered }) => {
      convexMock.mutation(api.verseMemory.recordAttempt).mockResolvedValue({
        status: "learning",
        learnStage: 2,
        stageReps: 0,
        ease: 2.3,
        intervalDays: 0,
        dueAt: getSessionNow() + MIN_LEARNING_LOCK_MS,
        consecutiveCorrect: 3,
        lapses: 0,
        earlyReviewApplied: false,
      });
      const verse = queuedVerse("Psalms", 23, 1, "learning");
      renderLearn(nextVerseView(), {
        passages: [],
        learnQueue: [{ ...verse, memory: { ...verse.memory, stageReps: 2 } }],
        stats,
      });

      await userEvent.click(await screen.findByLabelText("Your verse"));
      await userEvent.paste(PSALM_23_1);
      await userEvent.click(
        screen.getByRole("button", { name: /Check answer/ }),
      );
      await userEvent.click(
        await screen.findByRole("button", { name: /Continue/ }),
      );

      expect(await screen.findByRole("button", { name: "Done" })).toBeVisible();
      expect(
        screen.queryAllByRole("link", { name: "Extra practice" }),
      ).toHaveLength(offered ? 1 : 0);
    },
  );

  it("offers something new when the learn queue is empty", async () => {
    renderLearn(nextVerseView(), { passages: [], learnQueue: [] });

    expect(
      await screen.findByRole("heading", { name: "Nothing new today" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pick something new to memorize."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Start something new" }),
    ).toHaveAttribute("href", "/memory");

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );
    expect(onExitHome).toHaveBeenCalledTimes(1);
  });

  it("says what unlocks next when today's steps are done", async () => {
    renderLearn(nextVerseView(), {
      passages: [],
      learnQueue: [],
      inMemory: [
        inMemoryVerse("Romans", 8, 28, {
          status: "learning",
          learnStage: 1,
          dueAt: getSessionNow() + DAY_MS,
          lastReviewedAt: getSessionNow(),
        }),
      ],
    });

    expect(
      await screen.findByRole("heading", { name: "Nothing new today" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Tomorrow you'll fill in the blanks."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Start something new" }),
    ).not.toBeInTheDocument();
  });

  it("opens the same pack again after Back", async () => {
    const first = renderLearn(nextVerseView());

    await userEvent.click(
      await screen.findByRole("button", { name: "Back to Memory" }),
    );
    expect(onExitHome).toHaveBeenCalledTimes(1);

    first.unmount();
    onExitHome.mockClear();
    renderLearn(nextVerseView());

    expect(await screen.findByText(JUDE)).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
  });

  it("still opens a pack dismissed on an earlier local day", async () => {
    dismissLearnPackForToday(
      PACK_JUDE,
      learnDismissDayKey(getSessionNow()) - 1,
    );
    renderLearn(nextVerseView());

    expect(await screen.findByText(JUDE)).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();
  });

  it("drops a missing passage on Back and opens the next pack next visit", async () => {
    const first = renderLearn(nextVerseView(), {
      missingPackIds: [PACK_JUDE],
    });

    expect(await screen.findByText("Passage not found")).toBeInTheDocument();
    expect(screen.queryByText(JUDE)).not.toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );

    expect(onExitHome).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Passage not found")).toBeInTheDocument();
    expect(screen.queryByText(THIRD_JOHN)).not.toBeInTheDocument();

    first.unmount();
    onExitHome.mockClear();
    renderLearn(nextVerseView(), { missingPackIds: [PACK_JUDE] });

    expect(await screen.findByText(THIRD_JOHN)).toBeInTheDocument();
    expect(screen.queryByText("Passage not found")).not.toBeInTheDocument();
    expect(screen.queryByText(JUDE)).not.toBeInTheDocument();
  });
});
