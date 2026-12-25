import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VerseDetailData } from "@/components/memory/verse-detail";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import {
  COUNTED_TODAY_CLOSING,
  NEED_A_REFRESHER_LABEL,
  NOW_TRY_WITHOUT_HINTS,
  PRACTICE_ONLY_CLOSING,
  PRACTICE_PASS_LINE,
  REFRESH_IT_FIRST_LABEL,
  REFRESH_SAVE_ERROR,
  TRY_ANOTHER_REFRESHER_LABEL,
  refresherHeader,
} from "@/lib/memory-copy";
import { DAY_MS, REVIEW_LAPSE_LEARN_STAGE } from "@/lib/memory-scheduler";
import {
  BAD_MISS,
  CLOSE_MISS,
  FIRST_ID,
  HELD_ID,
  PASSAGE_ONE,
  VERSE_REF_ID,
  applyHeldVerse,
  getChaptersBatch,
  getPassage,
  getVerseDetail,
  heldSchedule,
  holdVerse,
  psalm23,
  recordVerse,
  renderComposite,
  reviewingVerse,
  secondReviewingVerse,
  span,
  stillDueSchedule,
} from "@/test/practice-board-kit";
import { mockStepLabelLayout } from "@/test/step-label-layout";

import {
  PracticeBoard,
  type PracticeRunState,
  type PracticeSessionResult,
  type PracticeVerse,
} from "./practice-board";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/review", state: {} }),
}));

// Refresh's first First letters step letters the first half of each hinted
// verse, so its hint is predictable here (the random pick is unit-tested).
vi.mock("@/lib/verse-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verse-hint")>()),
  seededRandom: () => () => 0,
}));

describe("PracticeBoard pre-try refresher", () => {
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

  function renderReview(
    extra: Partial<Parameters<typeof PracticeBoard>[0]> = {},
  ) {
    return render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="review"
          verses={[reviewingVerse, secondReviewingVerse]}
          scopeLabel="Memory"
          onExit={() => {}}
          remainingDue={0}
          {...extra}
        />
      </TooltipProvider>,
    );
  }

  async function openRefresher() {
    const link = await screen.findByRole("button", {
      name: NEED_A_REFRESHER_LABEL,
    });
    await userEvent.click(link);
  }

  it("shows the quiet link on a due Memorized verse once the text has loaded", async () => {
    renderReview();
    const link = await screen.findByRole("button", {
      name: NEED_A_REFRESHER_LABEL,
    });
    await waitFor(() => {
      expect(link).toBeVisible();
    });
  });

  it("hides the link on Learning, New, the Learn flow, and composite cards", async () => {
    const hideLink = () => {
      expect(
        screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
      ).not.toBeInTheDocument();
    };

    const learning = render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="review"
          verses={[{ ...reviewingVerse, status: "learning", learnStage: 3 }]}
          scopeLabel="Memory"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    hideLink();
    learning.unmount();

    const learnFlow = render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="learning"
          verses={[reviewingVerse]}
          scopeLabel="Memory"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    hideLink();
    learnFlow.unmount();

    const asNew = render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="review"
          verses={[{ ...reviewingVerse, status: "new", learnStage: 0 }]}
          scopeLabel="Memory"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    expect(
      await screen.findByText("Read it through, then continue"),
    ).toBeInTheDocument();
    hideLink();
    asNew.unmount();

    getPassage.mockResolvedValue(psalm23);
    getChaptersBatch.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    const pack = renderComposite();
    expect(
      await screen.findByLabelText("Your recited passage"),
    ).toBeInTheDocument();
    hideLink();
    pack.unmount();
  });

  it("hides the link when verse text fails to load", async () => {
    getPassage.mockRejectedValue(new Error("ESV is down"));
    renderReview({ verses: [reviewingVerse] });
    expect(
      await screen.findByText("Couldn't load verse text."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
  });

  it("hides the link while verse text is still loading", async () => {
    getPassage.mockReturnValue(new Promise(() => {}));
    renderReview({ verses: [reviewingVerse] });
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No hint text/)).not.toBeInTheDocument();
  });

  function verseHint(text: string) {
    return screen.getByText(
      (_, element) => element?.tagName === "P" && element.textContent === text,
    );
  }

  it("skips the every-word step after an 85%+ first try (F1)", async () => {
    renderReview();
    await openRefresher();
    await screen.findByText(refresherHeader(1));
    // Half the words lettered, the rest blank, never a visible word (F1).
    expect(
      verseHint("T__ L___ i_ m_ s_______; _ _____ ___ ____."),
    ).toBeInTheDocument();
    const box = await screen.findByLabelText("Your verse");
    await userEvent.click(box);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.getByText(refresherHeader(1))).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(screen.getByText(refresherHeader(2))).toBeVisible();
    expect(screen.getByText(NOW_TRY_WITHOUT_HINTS)).toBeVisible();
  });

  it("opens First letters, Continue under 85% to every word, Try again there, then From memory (F2, F9, F10)", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await openRefresher();

    await waitFor(() => {
      expect(screen.getByText(refresherHeader(1))).toBeVisible();
    });
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    const step1Box = await screen.findByLabelText("Your verse");
    expect(step1Box).toHaveValue("");
    expect(step1Box).toHaveFocus();

    await userEvent.paste("nope");
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/review it again sooner/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(refresherHeader(1, 3))).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(screen.getByText(refresherHeader(2, 3))).toBeVisible();
    expect(
      verseHint("T__ L___ i_ m_ s_______; I s____ n__ w___."),
    ).toBeInTheDocument();
    const everyWordBox = screen.getByLabelText("Your verse");
    expect(everyWordBox).toHaveValue("");
    await waitFor(() => expect(everyWordBox).toHaveFocus());

    await userEvent.paste("nope");
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Try again/ }),
    );
    expect(screen.getByText(refresherHeader(2, 3))).toBeVisible();
    expect(
      verseHint("T__ L___ i_ m_ s_______; I s____ n__ w___."),
    ).toBeInTheDocument();
    const retried = screen.getByLabelText("Your verse");
    expect(retried).toHaveValue("");
    expect(retried).toHaveFocus();

    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByTestId("confetti-burst")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    expect(screen.getByText(refresherHeader(3, 3))).toBeVisible();
    expect(screen.getByText(NOW_TRY_WITHOUT_HINTS)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    const step2Box = screen.getByLabelText("Your verse");
    expect(step2Box).toHaveValue("");
    expect(step2Box).toHaveFocus();

    await waitFor(() => {
      const [state] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.attempts).toEqual([]);
      expect(state?.graded).toEqual([]);
    });
    expect(recordVerse).toHaveBeenCalledWith(
      expect.objectContaining({
        hint: "first-letters",
        holdSchedule: true,
      }),
    );
  });

  // Top bar ends at 105; the new step's answer box starts below the fold.
  it.each([
    ["fully in view stays put", 159, 159],
    ["partly under the top bar scrolls to the top", 99, 105],
    ["above the scroll area scrolls to the top", -40, 105],
  ])(
    "on Continue, a next step's label %s; Try again does not reveal it (#379)",
    async (_, labelTop, settledTop) => {
      const layout = mockStepLabelLayout(labelTop);
      try {
        renderReview();
        await openRefresher();
        const step1Box = await screen.findByLabelText("Your verse");
        await waitFor(() => expect(step1Box).toHaveFocus());
        await userEvent.paste("nope");
        await userEvent.click(
          screen.getByRole("button", { name: /Check answer/ }),
        );
        const continueButton = await screen.findByRole("button", {
          name: /Continue/,
        });
        layout.scrollToTop();
        await userEvent.click(continueButton);
        expect(screen.getByText(refresherHeader(2, 3))).toBeVisible();
        await waitFor(() => expect(layout.labelMeasures).not.toEqual([]));
        expect(layout.labelTop()).toBe(settledTop);
        const scrolls = layout.labelScrolls.length;
        expect(scrolls).toBe(labelTop === settledTop ? 0 : 1);
        const everyWordBox = screen.getByLabelText("Your verse");
        await waitFor(() => expect(everyWordBox).toHaveFocus());

        await userEvent.paste("nope");
        await userEvent.click(
          screen.getByRole("button", { name: /Check answer/ }),
        );
        await userEvent.click(
          await screen.findByRole("button", { name: /Try again/ }),
        );
        await waitFor(() =>
          expect(screen.getByLabelText("Your verse")).toHaveFocus(),
        );
        expect(layout.labelScrolls).toHaveLength(scrolls);
      } finally {
        layout.restore();
      }
    },
  );

  it.each([
    ["fully in view stays put", 159, 159],
    ["above the scroll area scrolls to the top", -40, 105],
  ])(
    "opening a refresher, the step 1 label %s (#397)",
    async (_, labelTop, settledTop) => {
      const layout = mockStepLabelLayout(labelTop);
      try {
        renderReview();
        const link = await screen.findByRole("button", {
          name: NEED_A_REFRESHER_LABEL,
        });
        layout.scrollToTop();
        await userEvent.click(link);
        expect(screen.getByText(refresherHeader(1, 2))).toBeInTheDocument();
        await waitFor(() =>
          expect(screen.getByLabelText("Your verse")).toHaveFocus(),
        );
        expect(layout.labelTop()).toBe(settledTop);
        expect(layout.labelScrolls).toHaveLength(
          labelTop === settledTop ? 0 : 1,
        );
      } finally {
        layout.restore();
      }
    },
  );

  it("opens the next verse at the top after a refresher (#397)", async () => {
    renderReview();
    await openRefresher();
    await userEvent.click(await screen.findByLabelText("Your verse"));
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    await userEvent.click(await screen.findByLabelText("Your verse"));
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });

    // The learner scrolled down to the result's Continue.
    const viewport = document.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    )!;
    let scrollTop = 0;
    Object.defineProperty(viewport, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
      },
    });
    viewport.scrollTop = 320;

    await userEvent.click(continueButton);
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(viewport.scrollTop).toBe(0);
  });

  it("keeps S1 pass copy on a pre-try From memory pass", async () => {
    renderReview();
    await openRefresher();
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByText(PRACTICE_PASS_LINE)).not.toBeInTheDocument();
  });

  it("offers Try another refresher after a counted From memory miss", async () => {
    renderReview();
    await openRefresher();
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );

    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste("nope");
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: /Continue/ })).toBeVisible();
    expect(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).toBeVisible();
    expect(
      screen.queryByText("Another refresher is practice only."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Try again/ }),
    ).not.toBeInTheDocument();
  });

  it("counts nothing when backing out before From memory", async () => {
    const onExit = vi.fn();
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onExit, onRunStateChange });
    await openRefresher();
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    expect(onExit).toHaveBeenCalled();
    const [state] = onRunStateChange.mock.lastCall ?? [];
    expect(state?.attempts).toEqual([]);
    expect(state?.graded).toEqual([]);
  });

  it("shows Try again on a counted save failure and resends the same now", async () => {
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(heldSchedule);

    renderReview();
    await openRefresher();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );

    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    expect(
      screen.queryByRole("button", { name: /Continue/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(
      await screen.findByRole("button", { name: /Continue/ }),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText(refresherHeader(2))).toBeVisible();
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();

    const calls = recordVerse.mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[1]?.[0]?.now).toBe(calls[2]?.[0]?.now);
    expect(calls[1]?.[0]?.refresherUsed).toBe(true);
    expect(calls[2]?.[0]?.refresherUsed).toBe(true);
    expect(calls[1]?.[0]?.accuracy).toBe(calls[2]?.[0]?.accuracy);
  });

  it("saves a counted From memory try once even if Check is activated twice", async () => {
    renderReview();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    const check = screen.getByRole("button", { name: /Check answer/ });
    check.click();
    check.click();
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(1);
    });
  });

  it("retries a cold From memory save with the same now", async () => {
    recordVerse
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(heldSchedule);

    renderReview();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    expect(continueButton).toBeVisible();
    expect(continueButton).toHaveFocus();

    const calls = recordVerse.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0]?.now).toBe(calls[1]?.[0]?.now);
    expect(calls[0]?.[0]?.refresherUsed).toBeUndefined();
  });
});

describe("PracticeBoard ••• Refresh", () => {
  const notDueVerse: PracticeVerse = {
    ...reviewingVerse,
    dueAt: getSessionNow() + 3 * 24 * 60 * 60 * 1000,
  };

  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
    recordVerse.mockResolvedValue(heldSchedule);
  });

  function renderRefresh(
    kind: "review" | "practice",
    verse: PracticeVerse,
    onExit = vi.fn(),
  ) {
    render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind={kind}
          verses={[verse]}
          scopeLabel="Psalm 23:1"
          onExit={onExit}
          backLabel="Back to verse"
          remainingDue={0}
          refresh
        />
      </TooltipProvider>,
    );
    return onExit;
  }

  async function recite(text: string) {
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(text);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
  }

  /** The card fades in on mount: wait until step 1 shows. */
  async function findStep1() {
    const header = await screen.findByText(refresherHeader(1));
    await waitFor(() => {
      expect(header).toBeVisible();
    });
  }

  async function passStep1() {
    await findStep1();
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
  }

  function recordCalls() {
    return recordVerse.mock.calls.map(
      ([args]) => args as Record<string, unknown>,
    );
  }

  function countedCalls() {
    return recordCalls().filter((args) => args.holdSchedule !== true);
  }

  it("opens straight at First letters, with no cold try first", async () => {
    renderRefresh("review", reviewingVerse);
    await findStep1();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/No hint text/)).not.toBeInTheDocument();
  });

  it.each([
    ["Practice, pass", "practice", PASSAGE_ONE, false],
    ["Practice, miss", "practice", BAD_MISS, true],
    ["Review reopened after it counted, pass", "review", PASSAGE_ONE, false],
    ["Review reopened after it counted, miss", "review", CLOSE_MISS, true],
  ] as const)(
    "is practice only on a not-due verse (%s) and Continue goes back",
    async (_, kind, answer, offersTryAnother) => {
      const onExit = renderRefresh(kind, notDueVerse);
      await passStep1();
      await recite(answer);
      expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
      expect(screen.getByText(/% correct/)).toBeVisible();
      expect(screen.queryByText(COUNTED_TODAY_CLOSING)).not.toBeInTheDocument();
      expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
      // Try another shows under 100% only.
      expect(
        screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }) !==
          null,
      ).toBe(offersTryAnother);

      await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(recordVerse).not.toHaveBeenCalled();
      expect(holdVerse).not.toHaveBeenCalled();
      expect(applyHeldVerse).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["pass", PASSAGE_ONE],
    ["miss", CLOSE_MISS],
  ] as const)(
    "counts From memory once on a due verse (%s) and Continue goes back",
    async (_, answer) => {
      const onExit = renderRefresh("review", reviewingVerse);
      await passStep1();
      expect(countedCalls()).toHaveLength(0);

      await recite(answer);
      expect(await screen.findByText(COUNTED_TODAY_CLOSING)).toBeVisible();
      expect(screen.getByText(/Next review/)).toBeVisible();
      expect(screen.queryByText(PRACTICE_ONLY_CLOSING)).not.toBeInTheDocument();
      expect(countedCalls()).toEqual([
        expect.objectContaining({
          verseRefId: VERSE_REF_ID,
          mode: "review",
          refresherUsed: true,
        }),
      ]);

      await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(countedCalls()).toHaveLength(1);
      expect(holdVerse).not.toHaveBeenCalled();
    },
  );

  it("keeps the counted line when a due bad miss drops the verse to Learning", async () => {
    // First letters saves as held; the counted From memory miss comes back
    // in Learning at fill in the blanks, as the server does for a lapse.
    recordVerse.mockResolvedValueOnce(heldSchedule).mockResolvedValue({
      ...stillDueSchedule,
      status: "learning",
      learnStage: REVIEW_LAPSE_LEARN_STAGE,
      intervalDays: 0,
      consecutiveCorrect: 0,
      lapses: 1,
      dueAt: getSessionNow(),
    });
    const onExit = renderRefresh("review", {
      ...reviewingVerse,
      intervalDays: 1,
      consecutiveCorrect: 0,
    });
    await passStep1();
    await recite(BAD_MISS);
    expect(await screen.findByText(COUNTED_TODAY_CLOSING)).toBeVisible();
    expect(screen.queryByText(PRACTICE_ONLY_CLOSING)).not.toBeInTheDocument();
    expect(countedCalls()).toHaveLength(1);

    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(countedCalls()).toHaveLength(1);
  });

  it("keeps a later round after a counted miss practice only", async () => {
    const onExit = renderRefresh("review", reviewingVerse);
    await passStep1();
    await recite(CLOSE_MISS);
    await screen.findByText(COUNTED_TODAY_CLOSING);
    await userEvent.click(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    await passStep1();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(countedCalls()).toHaveLength(1);
  });

  it.each(["First letters", "From memory"] as const)(
    "counts nothing when backing out at %s",
    async (step) => {
      const onExit = renderRefresh("review", reviewingVerse);
      if (step === "First letters") {
        await findStep1();
        await recite(PASSAGE_ONE);
        await screen.findByRole("button", { name: /Continue/ });
      } else {
        await passStep1();
      }
      await userEvent.click(
        screen.getByRole("button", { name: "Back to verse" }),
      );
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(countedCalls()).toHaveLength(0);
      expect(holdVerse).not.toHaveBeenCalled();
      expect(applyHeldVerse).not.toHaveBeenCalled();
    },
  );

  it("holds the counted line until the result is saved", async () => {
    // First letters saves; the From memory save fails.
    recordVerse
      .mockResolvedValueOnce(heldSchedule)
      .mockRejectedValue(new Error("offline"));
    renderRefresh("review", reviewingVerse);
    await passStep1();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText(REFRESH_SAVE_ERROR)).toBeVisible();
    expect(screen.queryByText(COUNTED_TODAY_CLOSING)).not.toBeInTheDocument();
  });
});

describe("PracticeBoard stale Refresh it first", () => {
  const NOW = getSessionNow();
  const notDueVerse: PracticeVerse = {
    ...reviewingVerse,
    dueAt: NOW + 3 * DAY_MS,
  };

  /** `verseDetail` for the card's stale check; only the fields it reads. */
  function verseDetail(
    over: {
      status?: "reviewing" | "mastered" | "learning" | "new";
      dueAt?: number;
      intervalDays?: number;
      startedOverAt?: number;
      accuracies?: number[];
      attempts?: Array<{ accuracy: number; createdAt: number }>;
    } = {},
  ): VerseDetailData {
    const attempts =
      over.attempts ??
      (over.accuracies ?? [92]).map((accuracy, index) => ({
        accuracy,
        createdAt: NOW - (index + 1) * DAY_MS,
      }));
    return {
      verseRefId: VERSE_REF_ID,
      ...span(1, 1),
      isHearted: true,
      heartedAt: NOW - 20 * DAY_MS,
      inMemory: true,
      isDue: true,
      status: over.status ?? "reviewing",
      learnStage: 3,
      stageReps: 0,
      ease: 2.3,
      dueAt: over.dueAt ?? NOW - 1000,
      intervalDays: over.intervalDays ?? 5,
      consecutiveCorrect: 1,
      lapses: 0,
      lastReviewedAt: attempts[0]?.createdAt,
      startedOverAt: over.startedOverAt,
      attempts: attempts.map((attempt) => ({
        ...attempt,
        quality: "close",
        stage: 3,
        mode: "review",
      })),
      difficulty: null,
    };
  }
  const overdueDetail = verseDetail({ dueAt: NOW - 8 * DAY_MS });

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

  function renderBoard(
    extra: Partial<Parameters<typeof PracticeBoard>[0]> = {},
  ) {
    return render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="review"
          verses={[reviewingVerse]}
          scopeLabel="Memory"
          onExit={() => {}}
          remainingDue={0}
          {...extra}
        />
      </TooltipProvider>,
    );
  }

  async function findVisibleLink(): Promise<HTMLElement> {
    const link = await screen.findByRole("button", {
      name: NEED_A_REFRESHER_LABEL,
    });
    await waitFor(() => {
      expect(link).toBeVisible();
    });
    return link;
  }

  const cue = () =>
    screen.queryByRole("button", { name: REFRESH_IT_FIRST_LABEL });

  /** A stale card shows only Refresh it first, no quiet link (AC10). */
  async function findVisibleCue(): Promise<HTMLElement> {
    const button = await screen.findByRole("button", {
      name: REFRESH_IT_FIRST_LABEL,
    });
    await waitFor(() => {
      expect(button).toBeVisible();
    });
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    return button;
  }

  async function recite(text: string) {
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(text);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
  }

  async function passStep1() {
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
  }

  function expectNoProgressWrite() {
    expect(recordVerse).not.toHaveBeenCalled();
    expect(holdVerse).not.toHaveBeenCalled();
    expect(applyHeldVerse).not.toHaveBeenCalled();
  }

  it("puts only an outlined Refresh it first under the sentence on a stale due verse", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard();
    const button = await findVisibleCue();
    const sentence = screen.getByText(
      "No hint text. Type the verse from memory, then check your answer.",
    );

    expect(button).toBeVisible();
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveAttribute("data-variant", "outline");
    expect(button).toHaveAccessibleName(REFRESH_IT_FIRST_LABEL);
    expect(button).toHaveClass("whitespace-normal", "h-auto", "max-w-full");
    expect(button).not.toHaveClass("whitespace-nowrap", "flex-1");
    expect(button).toHaveClass("focus-visible:ring-[3px]");
    expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(button).not.toHaveAttribute("aria-describedby");
    expect(
      sentence.compareDocumentPosition(button) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // No reason line: nothing new besides the button.
    expect(screen.queryByText(/stale|been a while/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Your verse")).toHaveFocus();
    expect(getVerseDetail).toHaveBeenCalledWith({
      verseRefId: VERSE_REF_ID,
      now: NOW,
    });
  });

  it.each([
    [
      "2 of the last 3 tries under 60%",
      verseDetail({ accuracies: [40, 90, 59] }),
    ],
    [
      "overdue by its own gap",
      verseDetail({ intervalDays: 20, dueAt: NOW - 20 * DAY_MS }),
    ],
    [
      "Mastered and overdue",
      verseDetail({
        status: "mastered",
        intervalDays: 35,
        dueAt: NOW - 35 * DAY_MS,
      }),
    ],
  ])("shows the button when %s", async (_label, detail) => {
    getVerseDetail.mockReturnValue(detail);
    renderBoard({
      verses: [{ ...reviewingVerse, status: detail.status }],
    });
    await findVisibleCue();
  });

  it.each([
    [
      "1 of 3 under 60% and a 60–84% try",
      verseDetail({ accuracies: [40, 72, 95] }),
    ],
    [
      "overdue under its own gap",
      verseDetail({ intervalDays: 20, dueAt: NOW - 10 * DAY_MS }),
    ],
    ["overdue under 7 days", verseDetail({ dueAt: NOW - 6 * DAY_MS })],
    [
      "misses only from before a Start over",
      verseDetail({
        startedOverAt: NOW - 2 * DAY_MS,
        attempts: [
          { accuracy: 95, createdAt: NOW - DAY_MS },
          { accuracy: 20, createdAt: NOW - 3 * DAY_MS },
          { accuracy: 10, createdAt: NOW - 4 * DAY_MS },
        ],
      }),
    ],
  ])("shows only the quiet link when %s", async (_label, detail) => {
    getVerseDetail.mockReturnValue(detail);
    renderBoard();
    await findVisibleLink();
    expect(cue()).not.toBeInTheDocument();
  });

  it("never shows on Learning, New, the Learn flow, or a pack card", async () => {
    getVerseDetail.mockReturnValue(
      verseDetail({ dueAt: NOW - 30 * DAY_MS, accuracies: [10, 20, 30] }),
    );
    const noCueOrLink = () => {
      expect(cue()).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
      ).not.toBeInTheDocument();
    };

    const learning = renderBoard({
      verses: [{ ...reviewingVerse, status: "learning", learnStage: 3 }],
    });
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    noCueOrLink();
    learning.unmount();

    const learnFlow = renderBoard({ kind: "learning" });
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    noCueOrLink();
    learnFlow.unmount();

    const asNew = renderBoard({
      verses: [{ ...reviewingVerse, status: "new", learnStage: 0 }],
    });
    expect(
      await screen.findByText("Read it through, then continue"),
    ).toBeInTheDocument();
    noCueOrLink();
    asNew.unmount();

    getChaptersBatch.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
    const pack = renderComposite();
    expect(
      await screen.findByLabelText("Your recited passage"),
    ).toBeInTheDocument();
    noCueOrLink();
    pack.unmount();

    // None of these even read the history.
    expect(getVerseDetail).not.toHaveBeenCalled();
  });

  it("shows no button while the text loads or after it fails", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    getPassage.mockReturnValue(new Promise(() => {}));
    const loading = renderBoard();
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(cue()).not.toBeInTheDocument();
    loading.unmount();

    getPassage.mockRejectedValue(new Error("ESV is down"));
    renderBoard();
    expect(
      await screen.findByText("Couldn't load verse text."),
    ).toBeInTheDocument();
    expect(cue()).not.toBeInTheDocument();
  });

  it("never appears once typing has started, even if the history arrives later", async () => {
    // History has not loaded yet.
    renderBoard();
    await findVisibleLink();
    expect(cue()).not.toBeInTheDocument();
    const answer = screen.getByLabelText("Your verse");
    await userEvent.type(answer, "The");

    getVerseDetail.mockReturnValue(overdueDetail);
    await userEvent.type(answer, " Lord");
    expect(answer).toHaveValue("The Lord");
    expect(cue()).not.toBeInTheDocument();
    expect(answer).toHaveFocus();
  });

  it("appears when slow history arrives before typing, and stays while typing", async () => {
    const view = renderBoard();
    await findVisibleLink();
    expect(cue()).not.toBeInTheDocument();

    getVerseDetail.mockReturnValue(overdueDetail);
    view.rerender(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="review"
          verses={[reviewingVerse]}
          scopeLabel="Memory"
          onExit={() => {}}
          remainingDue={0}
        />
      </TooltipProvider>,
    );
    expect(cue()).toBeVisible();
    // The quiet link gives way to Refresh it first.
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Your verse")).toHaveFocus();

    await userEvent.type(screen.getByLabelText("Your verse"), "The");
    // Even if the history changes under it, the shown button holds.
    getVerseDetail.mockReturnValue(verseDetail());
    await userEvent.type(screen.getByLabelText("Your verse"), " L");
    expect(cue()).toBeVisible();
  });

  it("is reached by Tab before the answer box, and Enter opens the refresher with the answer focused", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard();
    const button = await findVisibleCue();
    const answer = screen.getByLabelText("Your verse");
    expect(answer).toHaveFocus();

    // Natural order: the button, then the answer box.
    await userEvent.tab({ shift: true });
    expect(button).toHaveFocus();
    await userEvent.tab();
    expect(answer).toHaveFocus();

    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    const step1 = screen.getByLabelText("Your verse");
    expect(step1).toHaveValue("");
    await waitFor(() => {
      expect(step1).toHaveFocus();
    });
    expect(cue()).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
  });

  it("opens the same refresher with Space", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard();
    (await findVisibleCue()).focus();
    await userEvent.keyboard(" ");
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    await waitFor(() => {
      expect(screen.getByLabelText("Your verse")).toHaveFocus();
    });
    expect(cue()).not.toBeInTheDocument();
  });

  it("due: the From memory try counts as today's review, then Continue moves on", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockResolvedValueOnce(heldSchedule);
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderBoard({
      verses: [reviewingVerse, secondReviewingVerse],
      onRunStateChange,
    });
    await userEvent.click(await findVisibleCue());
    await passStep1();
    expect(cue()).not.toBeInTheDocument();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByText(PRACTICE_ONLY_CLOSING)).not.toBeInTheDocument();
    expect(cue()).not.toBeInTheDocument();

    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(2);
    });
    expect(recordVerse).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ hint: "first-letters", holdSchedule: true }),
    );
    const counted = recordVerse.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(counted).toMatchObject({
      verseRefId: VERSE_REF_ID,
      mode: "review",
      quality: "exact",
      refresherUsed: true,
    });
    expect(counted).not.toHaveProperty("holdSchedule");
    await waitFor(() => {
      const [state] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.graded).toEqual([FIRST_ID]);
    });

    // Continue moves on as S4 does; the next card starts clean.
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    const next = await screen.findByLabelText("Your verse");
    await waitFor(() => {
      expect(next).toHaveFocus();
    });
    expect(next).toHaveValue("");
    expect(screen.queryByText(refresherHeader(1))).not.toBeInTheDocument();
  });

  it("due: a From memory miss follows the counted miss path", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard();
    await userEvent.click(await findVisibleCue());
    await passStep1();
    await recite(BAD_MISS);
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).toBeVisible();
    expect(cue()).not.toBeInTheDocument();
  });

  it("due Practice card: shows the button and its From memory try counts", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockResolvedValueOnce(heldSchedule);
    renderBoard({ kind: "practice" });
    await userEvent.click(await findVisibleCue());
    await passStep1();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByText(PRACTICE_ONLY_CLOSING)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(2);
    });
    expect(recordVerse.mock.calls[1]?.[0]).toMatchObject({
      mode: "practice",
      refresherUsed: true,
    });
  });

  it.each([
    ["pass", PASSAGE_ONE],
    ["miss", BAD_MISS],
  ] as const)(
    "not-due Practice: a %s ends practice only, writes nothing, and the button does not come back",
    async (_label, answer) => {
      getVerseDetail.mockReturnValue(
        verseDetail({ dueAt: notDueVerse.dueAt, accuracies: [30, 90, 20] }),
      );
      const onRunStateChange =
        vi.fn<
          (state: PracticeRunState, result: PracticeSessionResult) => void
        >();
      renderBoard({
        kind: "practice",
        verses: [notDueVerse],
        onRunStateChange,
      });
      await userEvent.click(await findVisibleCue());
      await passStep1();
      await recite(answer);
      expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
      expectNoProgressWrite();
      const [state, result] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.graded).toEqual([]);
      expect(state?.attempts).toEqual([]);
      expect(result?.attempts).toEqual([]);
      expect(state?.progress[FIRST_ID]).toMatchObject({
        status: notDueVerse.status,
        learnStage: notDueVerse.learnStage,
        stageReps: notDueVerse.stageReps,
        intervalDays: notDueVerse.intervalDays,
        ease: notDueVerse.ease,
        dueAt: notDueVerse.dueAt,
      });

      if (answer === PASSAGE_ONE) {
        // Continue returns to the cold try: link only, answer focused.
        await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
        const link = await findVisibleLink();
        expect(link).toBeEnabled();
        expect(cue()).not.toBeInTheDocument();
        const cold = screen.getByLabelText("Your verse");
        expect(cold).toHaveValue("");
        await waitFor(() => {
          expect(cold).toHaveFocus();
        });
      }
    },
  );

  it("is gone after a cold try and does not return on Try again", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard({ kind: "practice", verses: [notDueVerse] });
    await findVisibleCue();
    await recite(BAD_MISS);
    expect(cue()).not.toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole("button", { name: /Try again/ }),
    );
    const link = await findVisibleLink();
    expect(link).toBeEnabled();
    expect(cue()).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText("Your verse")).toHaveFocus();
    });
    expectNoProgressWrite();
  });

  it("is not added to a ••• Refresh, which already opens in the refresher", async () => {
    getVerseDetail.mockReturnValue(overdueDetail);
    renderBoard({ refresh: true });
    const header = await screen.findByText(refresherHeader(1));
    await waitFor(() => {
      expect(header).toBeVisible();
    });
    expect(cue()).not.toBeInTheDocument();
    expect(getVerseDetail).not.toHaveBeenCalled();
  });
});
