import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionNow } from "@/hooks/use-live-now";
import { REFRESH_SAVE_ERROR } from "@/lib/memory-copy";
import {
  MIN_LEARNING_LOCK_MS,
  type MemorySchedule,
} from "@/lib/memory-scheduler";
import { passageView } from "@/test/fixtures";
import {
  FIRST_ID,
  HELD_ID,
  PACK_ID,
  PASSAGE_ONE,
  PASSAGE_TWO,
  SECOND_ID,
  SECOND_REF_ID,
  VERSE_REF_ID,
  applyHeldVerse,
  compositeVerse,
  getChaptersBatch,
  getForPack,
  getPassage,
  heldSchedule,
  holdVerse,
  keyEnter,
  psalm23,
  recordPassage,
  recite,
  recordVerse,
  renderBoard,
  renderComposite,
  renderReview,
  secondReviewingVerse,
  span,
} from "@/test/practice-board-kit";

import type { Id } from "../../../../convex/_generated/dataModel";
import type { EsvChapterData } from "../../../../shared/esv-api";
import { verseRefKey } from "../../../../shared/verse-ref-key";

import {
  type PracticeRunState,
  type PracticeSessionResult,
  type PracticeVerse,
} from "./practice-board";

/*
 * The board itself: moving through a run, Learning, and a passage recited as
 * one card. Refreshers, held misses and practice-only runs have their own
 * suites next to this one, and `use-practice-saves.test.tsx` covers the saves.
 */

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/review", state: {} }),
}));

function railButton(reference: string): HTMLElement {
  return screen.getByRole("button", {
    name: new RegExp(`^${reference} \\(`),
  });
}

describe("PracticeBoard composite recitation", () => {
  beforeEach(() => {
    getForPack.mockReturnValue(passageView([], { shakyVerses: [] }));
    getChaptersBatch.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    getPassage.mockResolvedValue(psalm23);
    recordPassage.mockResolvedValue(
      passageView([], {
        status: "reviewing",
        ease: 2.35,
        intervalDays: 2.3,
        dueAt: getSessionNow() + 2 * 24 * 60 * 60 * 1000,
        consecutiveCorrect: 2,
        earlyReviewApplied: false,
      }),
    );
  });

  it("recites the passage as one card and grades it through passageMemory", async () => {
    const { container } = renderComposite();

    // Verse numbers are never typed: the concatenated text is the answer.
    const answer = await screen.findByLabelText("Your recited passage");
    await userEvent.click(answer);
    await userEvent.paste(`${PASSAGE_ONE} ${PASSAGE_TWO}`);

    const check = screen.getByRole("button", { name: /Check answer/ });
    await waitFor(() => {
      expect(check).toBeEnabled();
    });

    // Pack name as the title, a quiet verse-count subtitle, one rail row, and
    // no order toggle — it is a single passage in passage order.
    expect(
      container.querySelector('[data-slot="card-title"]'),
    ).toHaveTextContent("Psalm 23");
    expect(screen.getByText("2 verses · one recitation")).toBeInTheDocument();
    expect(
      screen.getByText("Recite the whole passage from memory"),
    ).toBeInTheDocument();
    expect(screen.getByText("Passage")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Shuffle/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", {
        name: /^Psalm 23 \(From memory step\)$/,
      }),
    ).toHaveLength(1);

    await userEvent.click(check);

    await waitFor(() => {
      expect(recordPassage).toHaveBeenCalledTimes(1);
    });
    const [args] = recordPassage.mock.calls[0];
    expect(args.packId).toBe(PACK_ID);
    expect(args.kind).toBe("review");
    expect(args.quality).toBe("exact");
    expect(args.accuracy).toBe(100);

    // The composite grade never touches the per-verse mutation.
    expect(recordVerse).not.toHaveBeenCalled();

    // The headline leads; the percentage is quiet text under it.
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.getByText("100% correct")).toBeVisible();
    expect(screen.queryByText("100% correct.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    // One summary, one accuracy, labeled with the pack — and no per-verse
    // practice shortcut into a single span.
    const summary = await screen.findByRole("heading", {
      name: /All caught up/,
    });
    expect(summary).toBeVisible();
    expect(screen.getByText("100%")).toBeVisible();
    const row = within(screen.getByRole("listitem"));
    expect(row.getByText("Psalm 23")).toBeVisible();
    expect(
      row.queryByRole("button", { name: "Practice" }),
    ).not.toBeInTheDocument();
  });

  it("shows a failed passage save and resends the same try", async () => {
    recordPassage.mockRejectedValueOnce(new Error("offline"));
    renderComposite();
    await recite(`${PASSAGE_ONE} ${PASSAGE_TWO}`, "Your recited passage");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    // A slow retry must not look like a new try to the server.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(
      await screen.findByRole("button", { name: /Continue/ }),
    ).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const { calls } = recordPassage.mock;
    expect(calls).toHaveLength(2);
    expect(calls[1]?.[0].now).toBe(calls[0]?.[0].now);
  });

  it("celebrates a word-for-word recitation in one banner with particles", async () => {
    renderComposite();

    await recite(`${PASSAGE_ONE} ${PASSAGE_TWO}`, "Your recited passage");

    const banner = (await screen.findByText("Perfect!")).closest(
      '[role="status"]',
    );
    expect(banner).toHaveAttribute("data-tone", "exact");
    expect(banner).toHaveTextContent("🎉");
    expect(banner).toHaveTextContent("100% correct");
    expect(banner).toHaveTextContent(/Next review in \d+ days\./);
    expect(screen.getByTestId("confetti-burst")).toBeInTheDocument();
  });

  describe("in Today's queue", () => {
    async function reciteAndContinue(
      onComplete: () => void,
      rest: PracticeVerse[] = [],
    ) {
      renderBoard({ verses: [compositeVerse, ...rest], onComplete });
      await recite(`${PASSAGE_ONE} ${PASSAGE_TWO}`, "Your recited passage");
      await userEvent.click(
        await screen.findByRole("button", { name: /Continue/ }),
      );
    }

    it("advances from a passage review to the next item", async () => {
      const onComplete = vi.fn();
      await reciteAndContinue(onComplete, [secondReviewingVerse]);

      expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
      expect(screen.queryByLabelText("Your recited passage")).toBeNull();
      expect(
        screen.queryByRole("heading", { name: "Review complete" }),
      ).toBeNull();
      expect(onComplete).not.toHaveBeenCalled();
      expect(recordPassage).toHaveBeenCalledTimes(1);
    });

    it("hands up the run after a passage review that is the last item", async () => {
      const onComplete = vi.fn();
      await reciteAndContinue(onComplete);

      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
      expect(
        screen.queryByRole("heading", { name: "Review complete" }),
      ).toBeNull();
      expect(recordPassage).toHaveBeenCalledTimes(1);
    });
  });

  it("opens a pack recitation already reviewed this session read-only", async () => {
    const unifiedId = `unified:${PACK_ID}`;
    renderBoard({
      verses: [
        compositeVerse,
        {
          ...compositeVerse,
          composite: undefined,
          verseRefId: "vr_ps23_1" as Id<"verseRefs">,
        },
      ],
      initialVerseId: unifiedId,
      runState: {
        progress: {
          [unifiedId]: {
            status: "reviewing",
            learnStage: 3,
            stageReps: 0,
            dueAt: getSessionNow() + 2 * 24 * 60 * 60 * 1000,
            intervalDays: 2.3,
          },
        },
        attempts: [],
        graded: [unifiedId],
      },
    });

    expect(await screen.findByText("Reviewed")).toBeInTheDocument();
    expect(screen.getByText(/^Next review /)).toBeInTheDocument();
    expect(screen.queryByLabelText("Your recited passage")).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(recordPassage).not.toHaveBeenCalled();
  });

  it("offers retry when the composite passage fails to load", async () => {
    getChaptersBatch.mockRejectedValue(new Error("ESV is down"));
    renderComposite();

    expect(
      await screen.findByText("Couldn't load verse text."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    getChaptersBatch.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByLabelText("Your recited passage"),
    ).toBeInTheDocument();
  });
});

/** What the server answers after a Learning try, on First letters by default. */
function learningSchedule(
  overrides: Partial<MemorySchedule> = {},
): MemorySchedule {
  return {
    status: "learning",
    learnStage: 1,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 0,
    dueAt: getSessionNow() + 1000,
    consecutiveCorrect: 1,
    lapses: 0,
    earlyReviewApplied: false,
    ...overrides,
  };
}

/** First letters is cleared, and Fill in the blanks waits for tomorrow. */
const DAY_DONE_SCHEDULE = learningSchedule({
  learnStage: 2,
  dueAt: getSessionNow() + MIN_LEARNING_LOCK_MS,
  consecutiveCorrect: 3,
});

const learningVerse: PracticeVerse = {
  verseRefId: VERSE_REF_ID,
  reference: span(1, 1),
  learnStage: 0,
  stageReps: 0,
  status: "learning",
  dueAt: getSessionNow() - 1000,
};

describe("PracticeBoard learning Read prime", () => {
  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
    recordVerse.mockResolvedValue(learningSchedule());
  });

  it("reads 42% learned for a 19-word verse at Challenge 0 (#395)", async () => {
    getPassage.mockResolvedValue({
      ...psalm23,
      verses: [
        {
          number: 1,
          text: "But seek first the kingdom of God and his righteousness, and all these things will be added to you.",
        },
        psalm23.verses[1],
      ],
    });
    renderBoard({
      kind: "learning",
      verses: [{ ...learningVerse, learnStage: 2, stageReps: 0 }],
    });
    // The card and the rail both show the bar.
    await waitFor(() => {
      const labels = screen
        .getAllByLabelText(/^Learning journey: /)
        .map((bar) => bar.getAttribute("aria-label"));
      expect(labels).toEqual([
        "Learning journey: Fill in the blanks · 42%",
        "Learning journey: Fill in the blanks · 42%",
      ]);
    });
  });

  it("advances from Read when Enter is pressed", async () => {
    const user = userEvent.setup();
    renderBoard({ kind: "learning", verses: [learningVerse] });

    await waitFor(() => {
      expect(screen.getByText("Read it through, then continue")).toBeVisible();
    });
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    await waitFor(() => {
      expect(continueButton).toBeEnabled();
    });

    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(1);
    });
    const [args] = recordVerse.mock.calls[0];
    expect(args.verseRefId).toBe(VERSE_REF_ID);
    expect(args.mode).toBe("learn");
    expect(args.stage).toBe(0);
    expect(args.quality).toBe("exact");

    expect(
      await screen.findByText("Type what you remember"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Read it through, then continue"),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText("Your verse")).toHaveFocus();
    });
  });

  it("shows a failed Read save, and Continue resends the same try", async () => {
    recordVerse.mockRejectedValueOnce(new Error("offline"));
    renderBoard({ kind: "learning", verses: [learningVerse] });
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    await waitFor(() => {
      expect(continueButton).toBeEnabled();
    });
    await userEvent.click(continueButton);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    expect(screen.getByText("Read it through, then continue")).toBeVisible();
    // A slow retry must not look like a new try to the server.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    expect(await screen.findByLabelText("Your verse")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const calls = recordVerse.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1]?.[0].now).toBe(calls[0]?.[0].now);
  });
});

const guidedVerse: PracticeVerse = {
  ...learningVerse,
  learnStage: 1,
};

describe("PracticeBoard learning step label", () => {
  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
  });

  it("shows the current step (1 of N), not completed count", async () => {
    renderBoard({ kind: "learning", verses: [guidedVerse] });

    expect(
      await screen.findByText(/First letters · 1 of \d+ today/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/First letters · 0 of/)).not.toBeInTheDocument();
  });

  it("advances the journey bar when a check settles, before Continue", async () => {
    recordVerse.mockResolvedValue(learningSchedule({ stageReps: 1 }));

    renderBoard({ kind: "learning", verses: [guidedVerse] });

    await screen.findByText(/First letters · 1 of \d+ today/);
    const pctBefore = Math.max(
      ...screen
        .getAllByLabelText(/Learning journey:/)
        .map((el) =>
          Number((el.getAttribute("aria-label") ?? "").match(/(\d+)%/)?.[1]),
        ),
    );

    await recite(PASSAGE_ONE);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    await waitFor(() => {
      const pctAfter = Math.max(
        ...screen
          .getAllByLabelText(/Learning journey:/)
          .map((el) =>
            Number((el.getAttribute("aria-label") ?? "").match(/(\d+)%/)?.[1]),
          ),
      );
      expect(pctAfter).toBeGreaterThan(pctBefore);
    });
    // Step label stays on the step just graded until Continue.
    expect(
      screen.getByText(/First letters · 1 of \d+ today/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Continue/ }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(
      await screen.findByText(/First letters · 2 of \d+ today/),
    ).toBeInTheDocument();
  });

  it("ends the day after clearing First letters instead of opening blanks", async () => {
    recordVerse.mockResolvedValue(DAY_DONE_SCHEDULE);

    renderBoard({
      kind: "learning",
      verses: [{ ...guidedVerse, stageReps: 2 }],
    });

    await recite(PASSAGE_ONE);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    expect(await screen.findByText("That's today's step.")).toBeInTheDocument();
    expect(
      screen.getByText("Tomorrow: Fill in the blanks"),
    ).toBeInTheDocument();
    expect(screen.getByText(/See you tomorrow!/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();
  });

  async function finishLastStep() {
    recordVerse.mockResolvedValue(DAY_DONE_SCHEDULE);
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
  }

  it("ends on Done with a ghost Extra practice that returns where it started", async () => {
    const onExit = vi.fn();
    renderBoard({
      kind: "learning",
      verses: [{ ...guidedVerse, stageReps: 2 }],
      onExit,
      backLabel: "Back to Memory",
      returnTo: "/memory",
      hasMemorized: true,
    });

    expect(
      screen.getByRole("button", { name: "Back to Memory" }),
    ).toBeInTheDocument();
    await finishLastStep();

    expect(await screen.findByText("That's today's step.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Extra practice" }),
    ).toHaveAttribute("href", "/memory/practice?return=%2Fmemory");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("leaves out Extra practice when nothing is memorized yet", async () => {
    renderBoard({
      kind: "learning",
      verses: [{ ...guidedVerse, stageReps: 2 }],
    });
    await finishLastStep();

    expect(
      await screen.findByRole("button", { name: "Done" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Extra practice" }),
    ).not.toBeInTheDocument();
  });

  it("hands the results up instead of a summary inside a longer session", async () => {
    const onComplete = vi.fn();
    renderBoard({
      kind: "learning",
      verses: [{ ...guidedVerse, stageReps: 2 }],
      progress: { label: "Learning · 1 verse", fraction: 0.4 },
      onComplete,
    });

    expect(
      screen.getByRole("progressbar", {
        name: "Session progress: Learning · 1 verse",
      }),
    ).toHaveAttribute("aria-valuenow", "40");
    await finishLastStep();

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete).toHaveBeenCalledWith({
      verses: [
        expect.objectContaining({
          reference: guidedVerse.reference,
          learnStage: 2,
          status: "learning",
        }),
      ],
      attempts: [],
    });
    expect(screen.queryByText("That's today's step.")).not.toBeInTheDocument();
  });
});

describe("PracticeBoard recall submit loading", () => {
  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
  });

  it("shows a failed Learning save until a retry of the same try goes through", async () => {
    recordVerse
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("still offline"))
      .mockResolvedValueOnce(learningSchedule({ stageReps: 1 }));
    renderBoard({ kind: "learning", verses: [guidedVerse] });
    await recite(PASSAGE_ONE);

    for (const sends of [1, 2]) {
      await waitFor(() => {
        expect(recordVerse).toHaveBeenCalledTimes(sends);
        expect(screen.getByRole("button", { name: /Try again/ })).toBeEnabled();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(REFRESH_SAVE_ERROR);
      // A slow retry must not look like a new try to the server.
      await new Promise((resolve) => setTimeout(resolve, 5));
      await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    }

    expect(
      await screen.findByRole("button", { name: /Continue/ }),
    ).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    const calls = recordVerse.mock.calls;
    expect(calls).toHaveLength(3);
    expect(new Set(calls.map(([args]) => args.now)).size).toBe(1);
  });

  it("keeps a counted result when Enter is held through Check after Saving…", async () => {
    let resolveRecord!: (value: MemorySchedule) => void;
    const pendingRecord = new Promise<MemorySchedule>((resolve) => {
      resolveRecord = resolve;
    });
    recordVerse.mockReturnValue(pendingRecord);

    renderBoard({ kind: "learning", verses: [guidedVerse] });

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    keyEnter(answer);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    resolveRecord(learningSchedule({ stageReps: 1 }));

    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    await waitFor(() => {
      expect(continueButton).toBeEnabled();
    });
    keyEnter(continueButton, true);
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();
  });

  it("shows Saving… instead of Try again while a miss is saving", async () => {
    let resolveRecord!: (value: MemorySchedule) => void;
    const pendingRecord = new Promise<MemorySchedule>((resolve) => {
      resolveRecord = resolve;
    });
    recordVerse.mockReturnValue(pendingRecord);

    renderBoard({ kind: "learning", verses: [guidedVerse] });

    await recite("not the verse");

    const savingButton = await screen.findByRole("button", {
      name: "Saving…",
    });
    expect(savingButton).toBeDisabled();
    expect(savingButton).toHaveAttribute("aria-busy", "true");
    expect(savingButton.querySelector("[data-icon=spinner]")).not.toBeNull();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();

    resolveRecord(learningSchedule({ consecutiveCorrect: 0 }));

    const tryAgain = await screen.findByRole("button", { name: /Try again/ });
    await waitFor(() => {
      expect(tryAgain).toBeEnabled();
      expect(tryAgain).not.toHaveAttribute("aria-busy");
    });
    expect(
      screen.queryByRole("button", { name: "Saving…" }),
    ).not.toBeInTheDocument();
  });
});

function learningRef(
  book: string,
  chapter: number,
  startVerse: number,
  endVerse = startVerse,
): PracticeVerse {
  return {
    verseRefId: `${book}.${chapter}.${startVerse}` as Id<"verseRefs">,
    reference: { book, chapter, startVerse, endVerse },
    learnStage: 1,
    stageReps: 0,
    status: "learning",
    dueAt: getSessionNow() - 1000,
  };
}

const psalm8: EsvChapterData = {
  canonical: "Psalm 8",
  copyright: "test",
  verses: [
    { number: 2, text: "Out of the mouth of babies and infants." },
    { number: 3, text: "When I look at your heavens." },
    { number: 4, text: "What is man that you are mindful of him." },
    {
      number: 5,
      text: "Yet you have made him a little lower than the heavenly beings.",
    },
  ],
};

const luke9: EsvChapterData = {
  canonical: "Luke 9",
  copyright: "test",
  verses: [
    { number: 23, text: "And he said to all, If anyone would come after me." },
    { number: 24, text: "For whoever would save his life will lose it." },
  ],
};

function verseRailLabels(): string[] {
  return screen
    .getAllByRole("button", { name: / step[,)]/ })
    .map((button) => button.textContent?.replace(/\s+/g, " ").trim() ?? "");
}

describe("PracticeBoard in-order Scripture sequence", () => {
  beforeEach(() => {
    getPassage.mockImplementation(({ query }: { query: string }) =>
      Promise.resolve(query === "Luke 9" ? luke9 : psalm8),
    );
  });

  it("keeps a mixed Continue Learning queue in Bible order with chapter groups", async () => {
    renderBoard({
      kind: "learning",
      verses: [
        learningRef("Luke", 9, 23, 24),
        learningRef("Psalms", 8, 5),
        learningRef("Psalms", 8, 3, 4),
        learningRef("Psalms", 8, 2),
      ],
    });

    expect(
      await screen.findByRole("button", {
        name: /Psalm 8:2 \(First letters step\)/,
      }),
    ).toBeVisible();
    expect(screen.getByText("Psalm 8")).toBeVisible();
    expect(screen.getByText("Luke 9")).toBeVisible();
    expect(
      screen.getByText(
        "Scripture order. Verses from the same chapter stay together.",
      ),
    ).toBeVisible();
    expect(verseRailLabels()).toEqual([
      "Psalm 8:2",
      "Psalm 8:3–4",
      "Psalm 8:5",
      "Luke 9:23–24",
    ]);

    await userEvent.click(screen.getByRole("button", { name: "Shuffle" }));
    expect(screen.getByText("Psalm 8")).toBeVisible();
    expect(screen.getByText("Luke 9")).toBeVisible();
    expect(
      screen.getByText("Sets stay together. Only the set order is random."),
    ).toBeVisible();
    const shuffled = verseRailLabels();
    expect(shuffled).toContain("Psalm 8:2");
    expect(
      shuffled.slice(
        shuffled.indexOf("Psalm 8:2"),
        shuffled.indexOf("Psalm 8:2") + 3,
      ),
    ).toEqual(["Psalm 8:2", "Psalm 8:3–4", "Psalm 8:5"]);
    expect(
      shuffled.join() === "Luke 9:23–24,Psalm 8:2,Psalm 8:3–4,Psalm 8:5" ||
        shuffled.join() === "Psalm 8:2,Psalm 8:3–4,Psalm 8:5,Luke 9:23–24",
    ).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: "In order" }));
    expect(verseRailLabels()).toEqual([
      "Psalm 8:2",
      "Psalm 8:3–4",
      "Psalm 8:5",
      "Luke 9:23–24",
    ]);
    expect(screen.getByText("Psalm 8")).toBeVisible();
    expect(screen.getByText("Luke 9")).toBeVisible();
  });

  it("hides Shuffle when the queue is a single chapter set", async () => {
    renderBoard({
      kind: "learning",
      verses: [
        learningRef("Psalms", 8, 5),
        learningRef("Psalms", 8, 3, 4),
        learningRef("Psalms", 8, 2),
      ],
    });

    expect(
      await screen.findByRole("button", {
        name: /Psalm 8:2 \(First letters step\)/,
      }),
    ).toBeVisible();
    expect(verseRailLabels()).toEqual([
      "Psalm 8:2",
      "Psalm 8:3–4",
      "Psalm 8:5",
    ]);
    expect(
      screen.queryByRole("button", { name: "Shuffle" }),
    ).not.toBeInTheDocument();
  });
});

describe("PracticeBoard spent reviews", () => {
  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
    recordVerse.mockResolvedValue(heldSchedule);
    holdVerse.mockResolvedValue({
      heldId: HELD_ID,
    });
    applyHeldVerse.mockResolvedValue({
      applied: true,
      schedule: heldSchedule,
    });
  });

  it("doesn't say the day is done when it wasn't told what else is due", async () => {
    renderBoard({ remainingDue: undefined });
    await recite(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(
      await screen.findByRole("heading", { name: "Review complete" }),
    ).toBeVisible();
    expect(screen.queryByText(/today's reviews/)).not.toBeInTheDocument();
  });

  it("opens a review spent this session read-only, with where it landed", async () => {
    renderReview();

    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();

    // Its next review is days away, not tomorrow.
    expect(railButton("Psalm 23:1")).toHaveAccessibleName(/step, done\)$/);
    await userEvent.click(railButton("Psalm 23:1"));

    expect(await screen.findByText("Reviewed")).toBeInTheDocument();
    expect(screen.getByText(/^Next review /)).toBeInTheDocument();
    expect(screen.getByText("Done for today")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Check answer/ }),
    ).not.toBeInTheDocument();
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  it("shows the picked verse's own progress after a missed one", async () => {
    renderReview();
    /** The rail's bar; both verses start on the same schedule. */
    const railProgress = () =>
      screen
        .getAllByLabelText(/ · \d+%$/)
        .at(-1)
        ?.getAttribute("aria-label");
    const unchecked = railProgress();

    await recite("The Lord is");
    await waitFor(() => {
      expect(railProgress()).not.toBe(unchecked);
    });

    await userEvent.click(railButton("Psalm 23:2"));
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(railProgress()).toBe(unchecked);
  });

  it("spends an 85–99% review on Continue only, then opens it read-only", async () => {
    renderReview();

    await recite("The Lord is my shepherd I shall not eat");
    expect(
      await screen.findByRole("button", { name: /Continue/ }),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /keep going/i }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    await userEvent.click(railButton("Psalm 23:1"));

    expect(await screen.findByText("Reviewed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).toBeNull();
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  it("lets Practice recall the same verse again, practice only once it is not due", async () => {
    renderReview({ kind: "practice" });

    // Due: the first Practice try is the review.
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(1);
    });
    await userEvent.click(railButton("Psalm 23:2"));
    await userEvent.click(railButton("Psalm 23:1"));

    // Now not due: another try is practice only and records nothing (R44).
    expect(screen.queryByText("Reviewed")).not.toBeInTheDocument();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  it("reports the card on screen when the learner moves in the run", async () => {
    const onCurrentVerseId = vi.fn<(id: string) => void>();
    renderReview({ onCurrentVerseId });

    await waitFor(() => {
      expect(onCurrentVerseId).toHaveBeenCalledWith(FIRST_ID);
    });
    await userEvent.click(railButton("Psalm 23:2"));
    expect(onCurrentVerseId).toHaveBeenLastCalledWith(SECOND_ID);
  });

  it("opens at the chosen verse and reports its run so it can resume", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    const { unmount } = renderReview({
      initialVerseId: SECOND_ID,
      onRunStateChange,
    });

    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    await recite(PASSAGE_TWO);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await waitFor(() => {
      const [state] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.graded).toEqual([SECOND_ID]);
      expect(state?.progress[SECOND_ID]?.dueAt).toBe(heldSchedule.dueAt);
    });
    const [state, result] = onRunStateChange.mock.lastCall ?? [];
    expect(result?.attempts).toHaveLength(1);
    unmount();

    renderReview({ initialVerseId: SECOND_ID, runState: state });
    expect(await screen.findByText("Reviewed")).toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).toBeNull();
    await userEvent.click(railButton("Psalm 23:1"));
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  const spentRun = (ids: string[]): PracticeRunState => ({
    progress: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          status: heldSchedule.status,
          learnStage: heldSchedule.learnStage,
          stageReps: 0,
          dueAt: heldSchedule.dueAt,
          intervalDays: heldSchedule.intervalDays,
        },
      ]),
    ),
    attempts: ids.map(() => ({ reference: span(1, 1), accuracy: 100 })),
    graded: ids,
  });

  it("finishes straight away when a run is picked back up with nothing left", async () => {
    const onComplete = vi.fn();
    renderReview({
      runState: spentRun([FIRST_ID, SECOND_ID]),
      initialVerseId: FIRST_ID,
      onComplete,
    });

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        attempts: [expect.anything(), expect.anything()],
      }),
    );
    expect(screen.queryByText("Reviewed")).not.toBeInTheDocument();
    expect(recordVerse).not.toHaveBeenCalled();
  });

  it("moves from a reviewed card to the next one with work left", async () => {
    renderReview();

    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    await userEvent.click(railButton("Psalm 23:1"));
    expect(await screen.findByText("Reviewed")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  it("finishes the run from the last spent card, as dismissing its result would", async () => {
    const onComplete = vi.fn();
    renderReview({
      runState: spentRun([FIRST_ID]),
      initialVerseId: SECOND_ID,
      onComplete,
    });

    await recite(PASSAGE_TWO);
    expect(await screen.findByText("Perfect!")).toBeInTheDocument();
    // Leave before dismissing the last result: every card is spent now.
    await userEvent.click(railButton("Psalm 23:1"));
    expect(await screen.findByText("Reviewed")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Next" }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(recordVerse).toHaveBeenCalledTimes(1);
  });

  it("moves on from a learning card that is done for today", async () => {
    renderBoard({
      kind: "learning",
      verses: [
        { ...guidedVerse, reference: span(1, 1) },
        {
          ...guidedVerse,
          verseRefId: SECOND_REF_ID,
          reference: span(2, 2),
        },
      ],
      initialVerseId: FIRST_ID,
      runState: {
        progress: {
          [FIRST_ID]: {
            status: "learning",
            learnStage: 2,
            stageReps: 0,
            dueAt: getSessionNow() + MIN_LEARNING_LOCK_MS,
          },
        },
        attempts: [],
        graded: [FIRST_ID],
      },
    });

    expect(await screen.findByText("Done for today")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
  });
});

describe("PracticeBoard session Home", () => {
  beforeEach(() => {
    getChaptersBatch.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    getPassage.mockResolvedValue(psalm23);
  });

  it("shows Go to Memory when Back does not go to Memory", async () => {
    renderBoard({
      verses: [compositeVerse],
      backLabel: "Back to John 3",
      exitHref: "/passage/John-3",
    });

    expect(
      await screen.findByRole("button", { name: "Back to John 3" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
  });

  it("hides Go to Memory when Back already goes to Memory", async () => {
    renderBoard({
      verses: [compositeVerse],
      backLabel: "Back to Memory",
      exitHref: "/memory",
    });

    expect(
      await screen.findByRole("button", { name: "Back to Memory" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Go to Memory" }),
    ).not.toBeInTheDocument();
  });
});

describe("PracticeBoard session order", () => {
  const genesis1: EsvChapterData = {
    canonical: "Genesis 1",
    copyright: "test",
    verses: [{ number: 1, text: "In the beginning, God created." }],
  };

  beforeEach(() => {
    getPassage.mockImplementation(({ query }: { query: string }) =>
      Promise.resolve(
        query === "Luke 9" ? luke9 : query === "Genesis 1" ? genesis1 : psalm8,
      ),
    );
  });

  function sessionVerses(): PracticeVerse[] {
    return [
      learningRef("Genesis", 1, 1),
      learningRef("Psalms", 8, 2),
      learningRef("Luke", 9, 23, 24),
    ];
  }

  it("keeps the shown card, rail highlight, and deal landing after Shuffle", async () => {
    renderBoard({
      kind: "learning",
      verses: sessionVerses(),
      initialVerseId: verseRefKey({
        book: "Psalms",
        chapter: 8,
        startVerse: 2,
        endVerse: 2,
      }),
    });

    await waitFor(() => {
      expect(railButton("Psalm 8:2")).toBeVisible();
    });
    expect(railButton("Psalm 8:2")).toHaveAttribute("aria-current", "true");
    await waitFor(() => {
      expect(screen.getByText("Verse 2 of 3")).toBeVisible();
    });

    await userEvent.click(screen.getByRole("button", { name: "Shuffle" }));

    expect(railButton("Psalm 8:2")).toHaveAttribute("aria-current", "true");
    const faces = screen.getAllByText("Shuffling your learning order");
    expect(faces.length).toBeGreaterThan(0);
    const lastFace = faces[faces.length - 1]?.closest("div");
    expect(lastFace).not.toBeNull();
    await waitFor(() => {
      expect(
        within(lastFace as HTMLElement).getByRole("heading", {
          name: "Psalm 8:2",
        }),
      ).toBeVisible();
    });
  });

  it("moves Next and a rail pick with the same list and highlight", async () => {
    const shown = verseRefKey({
      book: "Psalms",
      chapter: 8,
      startVerse: 2,
      endVerse: 2,
    });
    const luke = verseRefKey({
      book: "Luke",
      chapter: 9,
      startVerse: 23,
      endVerse: 24,
    });
    const onShow = vi.fn<(id: string) => void>();
    renderBoard({
      kind: "learning",
      verses: sessionVerses(),
      orderedIds: [
        shown,
        luke,
        verseRefKey({
          book: "Genesis",
          chapter: 1,
          startVerse: 1,
          endVerse: 1,
        }),
      ],
      shownId: shown,
      onShow,
    });

    await waitFor(() => {
      expect(railButton("Psalm 8:2")).toBeVisible();
    });
    expect(railButton("Psalm 8:2")).toHaveAttribute("aria-current", "true");
    expect(verseRailLabels()[0]).toBe("Psalm 8:2");
    await waitFor(() => {
      expect(screen.getByText("Verse 1 of 3")).toBeVisible();
    });

    await userEvent.click(railButton("Luke 9:23–24"));
    expect(onShow).toHaveBeenCalledWith(luke);
  });
});
