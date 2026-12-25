import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { reviewOutcomeMessage } from "@/components/study/verse-attempt-feedback";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import {
  NEED_A_REFRESHER_LABEL,
  PRACTICE_ONLY_CLOSING,
  PRACTICE_PASS_LINE,
  REFRESH_SAVE_ERROR,
  SESSION_COMPLETE_TITLE,
  TRY_ANOTHER_REFRESHER_LABEL,
  refresherHeader,
} from "@/lib/memory-copy";
import { DAY_MS, requiredRepsFor } from "@/lib/memory-scheduler";
import {
  checkedNow,
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";
import {
  countVerseWords,
  hintForProgress,
  maskVerseText,
} from "@/lib/verse-hint";
import {
  BAD_MISS,
  FIRST_ID,
  HELD_ID,
  PASSAGE_ONE,
  VERSE_REF_ID,
  applyHeldVerse,
  getPassage,
  heldSchedule,
  holdVerse,
  keyEnter,
  keyEnterUp,
  psalm23,
  recordVerse,
  reviewingVerse,
  span,
  stillDueSchedule,
} from "@/test/practice-board-kit";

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

describe("PracticeBoard not-due Practice", () => {
  const notDueVerse: PracticeVerse = {
    ...reviewingVerse,
    dueAt: getSessionNow() + 3 * 24 * 60 * 60 * 1000,
  };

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

  function renderPractice(
    extra: Partial<Parameters<typeof PracticeBoard>[0]> = {},
  ) {
    return render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="practice"
          verses={[notDueVerse]}
          scopeLabel="Memory"
          onExit={() => {}}
          {...extra}
        />
      </TooltipProvider>,
    );
  }

  async function recite(text: string) {
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(text);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
  }

  /** The card fades in from opacity 0 on mount; wait until it shows. */
  async function findVisibleRefresherLink(): Promise<HTMLElement> {
    const link = await screen.findByRole("button", {
      name: NEED_A_REFRESHER_LABEL,
    });
    await waitFor(() => {
      expect(link).toBeVisible();
    });
    return link;
  }

  function expectNoProgressWrite() {
    expect(recordVerse).not.toHaveBeenCalled();
    expect(holdVerse).not.toHaveBeenCalled();
    expect(applyHeldVerse).not.toHaveBeenCalled();
  }

  function sideJourneyLabel(): string | null {
    const panel = screen.getByText("Progress").parentElement;
    expect(panel).toBeInstanceOf(HTMLElement);
    return within(panel as HTMLElement)
      .getByLabelText(/Progress to mastered|Learning journey/)
      .getAttribute("aria-label");
  }

  it.each([
    ["pass", PASSAGE_ONE, "Perfect!"],
    ["miss", BAD_MISS, /Try again/],
  ] as const)(
    "a %s changes nothing: no write, no credit, no summary row",
    async (_label, answer, shown) => {
      const onRunStateChange =
        vi.fn<
          (state: PracticeRunState, result: PracticeSessionResult) => void
        >();
      renderPractice({ onRunStateChange });
      await findVisibleRefresherLink();
      const before = sideJourneyLabel();

      await recite(answer);
      if (typeof shown === "string") {
        expect(await screen.findByText(shown)).toBeVisible();
      } else {
        expect(
          await screen.findByRole("button", { name: shown }),
        ).toBeVisible();
      }

      expectNoProgressWrite();
      expect(sideJourneyLabel()).toBe(before);
      expect(
        screen.queryByText(/review it again sooner/),
      ).not.toBeInTheDocument();
      // No post-miss offer, and no next-review line: nothing was scheduled.
      expect(
        screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
      const [state, result] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.graded).toEqual([]);
      expect(state?.attempts).toEqual([]);
      // Level, gap and due date are what the card opened with.
      expect(state?.progress[FIRST_ID]).toMatchObject({
        status: notDueVerse.status,
        learnStage: notDueVerse.learnStage,
        stageReps: notDueVerse.stageReps,
        intervalDays: notDueVerse.intervalDays,
        ease: notDueVerse.ease,
        dueAt: notDueVerse.dueAt,
      });
      expect(result?.attempts).toEqual([]);
    },
  );

  it("shows the quiet link, and its refresher is practice only", async () => {
    renderPractice();
    await userEvent.click(await findVisibleRefresherLink());
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();

    await recite(BAD_MISS);
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    await recite(PASSAGE_ONE);
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(screen.getByText(PRACTICE_PASS_LINE)).toBeVisible();
    // A 100% practice pass leaves only Continue.
    expect(
      screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue/ })).toBeVisible();

    expectNoProgressWrite();
  });

  it("promises no sooner review on a not-due practice miss", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    await recite(BAD_MISS);
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    expect(
      screen.queryByText(/review it again sooner/),
    ).not.toBeInTheDocument();
    expectNoProgressWrite();
  });

  it("shows the miss result on a due review miss", async () => {
    render(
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
    await findVisibleRefresherLink();
    await recite(BAD_MISS);
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
  });

  it("keeps the miss result on a due Practice miss that counts", async () => {
    // The counted miss reschedules the verse past now; the result keeps the
    // line it was graded with.
    renderPractice({ verses: [reviewingVerse] });
    await findVisibleRefresherLink();
    await recite(BAD_MISS);
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(1);
    });
    expect(
      screen.getByText("You still need some work on this one."),
    ).toBeVisible();
  });

  // The saved result's due date, far from anything a preview would compute.
  const savedReview = {
    ...stillDueSchedule,
    intervalDays: 40,
    dueAt: getSessionNow() + 40 * 24 * 60 * 60 * 1000,
  };

  it.each(["review", "practice"] as const)(
    "a due %s pass shows Next review from the saved result",
    async (kind) => {
      recordVerse.mockResolvedValue(savedReview);
      renderPractice({ kind, verses: [reviewingVerse], remainingDue: 0 });
      await findVisibleRefresherLink();
      await recite(PASSAGE_ONE);

      await waitFor(() => {
        expect(recordVerse).toHaveBeenCalledTimes(1);
      });
      const line = reviewOutcomeMessage({
        outcome: "exact",
        nextSchedule: savedReview,
        now: Date.now(),
        lapsedToLearning: false,
      });
      expect(line).toMatch(/^Next review /);
      expect(await screen.findByText(line!)).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    },
  );

  it("uses the checked clock for Next review and device time for the save", async () => {
    resetServerClockForTests();
    setServerClockGap(-DAY_MS);
    recordVerse.mockResolvedValue(savedReview);
    const { unmount } = renderPractice({
      kind: "review",
      verses: [reviewingVerse],
      remainingDue: 0,
    });
    await findVisibleRefresherLink();
    await recite(PASSAGE_ONE);
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(1);
    });
    const [args] = recordVerse.mock.calls[0];
    expect(args.now).not.toBe(checkedNow(args.now));
    expect(Math.abs(args.now - Date.now())).toBeLessThan(5_000);
    const line = reviewOutcomeMessage({
      outcome: "exact",
      nextSchedule: savedReview,
      now: checkedNow(args.now),
      lapsedToLearning: false,
    });
    expect(line).toMatch(/^Next review /);
    expect(await screen.findByText(line!)).toBeVisible();
    unmount();
    resetServerClockForTests();
  });

  it.each(["review", "practice"] as const)(
    "a due %s save failure shows the review save error, then retries at the same time",
    async (kind) => {
      recordVerse
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce(savedReview);
      renderPractice({ kind, verses: [reviewingVerse], remainingDue: 0 });
      await findVisibleRefresherLink();
      await recite(PASSAGE_ONE);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        REFRESH_SAVE_ERROR,
      );
      expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
      await waitFor(() => {
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      });
      expect(recordVerse).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(/^Next review /)).toBeVisible();
      // The retry resends the same try, at the first try's time.
      const calls = recordVerse.mock.calls;
      expect(calls[1]?.[0]).toEqual(calls[0]?.[0]);
      expect(calls[0]?.[0]?.now).toEqual(expect.any(Number));
    },
  );

  it("keeps the result when Enter is held through Check, then advances after release", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    keyEnter(answer);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    const resultButton = screen.getByRole("button", {
      name: /Try again|Continue/,
    });
    keyEnter(resultButton, true);
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();

    keyEnterUp(resultButton);
    keyEnter(resultButton);
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText("Perfect!")).not.toBeInTheDocument();
  });

  it("checks then advances on two separate Enter presses", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    keyEnter(answer);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    const resultButton = screen.getByRole("button", {
      name: /Try again|Continue/,
    });
    keyEnterUp(resultButton);
    keyEnter(resultButton);
    keyEnterUp(resultButton);
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText("Perfect!")).not.toBeInTheDocument();
  });

  it("advances from the result on a fresh Space", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    keyEnter(answer);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    const resultButton = screen.getByRole("button", {
      name: /Try again|Continue/,
    });
    keyEnterUp(resultButton);
    fireEvent.keyDown(resultButton, { key: " " });
    fireEvent.keyUp(resultButton, { key: " " });
    fireEvent.click(resultButton, { detail: 0 });
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText("Perfect!")).not.toBeInTheDocument();
  });

  it("advances from the result on a programmatic click", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const resultButton = await screen.findByRole("button", {
      name: /Try again|Continue/,
    });
    resultButton.click();
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText("Perfect!")).not.toBeInTheDocument();
  });

  it("keeps the result when Space is held through Check", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    const check = screen.getByRole("button", { name: /Check answer/ });
    fireEvent.keyDown(check, { key: " " });
    await userEvent.click(check);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    const resultButton = screen.getByRole("button", {
      name: /Try again|Continue/,
    });
    fireEvent.click(resultButton, { detail: 0 });
    expect(screen.getByText("Perfect!")).toBeVisible();

    fireEvent.keyUp(resultButton, { key: " " });
    fireEvent.click(resultButton, { detail: 0 });
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();
  });

  it("ignores a double-click on Check answer, then a later click continues", async () => {
    renderPractice();
    await findVisibleRefresherLink();
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    const resultButton = await screen.findByRole("button", {
      name: /Try again|Continue/,
    });
    fireEvent.click(resultButton, { detail: 2 });
    expect(screen.getByText("Perfect!")).toBeVisible();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();

    await userEvent.click(resultButton);
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText("Perfect!")).not.toBeInTheDocument();
  });

  it("a not-due Practice result shows neither Next review nor a save error", async () => {
    recordVerse.mockRejectedValue(new Error("offline"));
    renderPractice();
    await findVisibleRefresherLink();
    await recite(PASSAGE_ONE);

    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(
      await screen.findByRole("button", { name: /Try again|Continue/ }),
    ).toBeEnabled();
    expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectNoProgressWrite();
  });

  it("offers the quiet link on a due Practice card, and its From memory try counts", async () => {
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockResolvedValueOnce(heldSchedule);
    renderPractice({ verses: [reviewingVerse] });

    await userEvent.click(await findVisibleRefresherLink());
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
    await recite(PASSAGE_ONE);
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByText(PRACTICE_ONLY_CLOSING)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledTimes(2);
    });
    expect(recordVerse).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        mode: "practice",
        hint: "first-letters",
        holdSchedule: true,
      }),
    );
    const counted = recordVerse.mock.calls[1]?.[0] as Record<string, unknown>;
    expect(counted).toMatchObject({
      verseRefId: VERSE_REF_ID,
      mode: "practice",
      quality: "exact",
      refresherUsed: true,
    });
    expect(counted).not.toHaveProperty("holdSchedule");
    expect(counted).not.toHaveProperty("hint");
  });
});

describe("PracticeBoard Practice more", () => {
  // Cleared Fill in the blanks today: From memory opens tomorrow.
  const lockedVerse: PracticeVerse = {
    verseRefId: VERSE_REF_ID,
    reference: span(1, 1),
    learnStage: 3,
    stageReps: 0,
    status: "learning",
    dueAt: getSessionNow() + DAY_MS,
    lastReviewedAt: getSessionNow() - 60_000,
    ease: 2.3,
    intervalDays: 0,
    consecutiveCorrect: 4,
    lapses: 0,
  };

  beforeEach(() => {
    getPassage.mockResolvedValue(psalm23);
    recordVerse.mockResolvedValue(heldSchedule);
  });

  function renderPracticeMore(
    extra: Partial<Parameters<typeof PracticeBoard>[0]> = {},
  ) {
    return render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="practice"
          verses={[lockedVerse]}
          scopeLabel="Psalm 23:1"
          onExit={() => {}}
          {...extra}
        />
      </TooltipProvider>,
    );
  }

  async function recite(text: string) {
    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(text);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
  }

  function expectNoWrite() {
    expect(recordVerse).not.toHaveBeenCalled();
    expect(holdVerse).not.toHaveBeenCalled();
    expect(applyHeldVerse).not.toHaveBeenCalled();
  }

  /** The card fades in from opacity 0 on mount; wait until the text shows. */
  async function expectShown(text: string) {
    const element = await screen.findByText(text);
    await waitFor(() => {
      expect(element).toBeVisible();
    });
  }

  it("practices the step just finished, with no count or journey bar (M1-M3)", async () => {
    renderPracticeMore();

    await expectShown("Practice · Fill in the blanks");
    expect(screen.getByText("Verse 1 of 1")).toBeInTheDocument();
    expect(await screen.findByLabelText("Your verse")).toBeInTheDocument();
    expect(screen.queryByText(/ today$/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Learning journey/)).not.toBeInTheDocument();
    expect(screen.queryByText("Progress")).not.toBeInTheDocument();
    expect(screen.queryByText("Done for today")).not.toBeInTheDocument();
  });

  it("records nothing, ends each try with the practice line, and runs again any number of times (M8)", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    const { unmount } = renderPracticeMore({ onRunStateChange });

    await recite(PASSAGE_ONE);
    await expectShown(PRACTICE_ONLY_CLOSING);
    expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));

    await recite(BAD_MISS);
    await expectShown(PRACTICE_ONLY_CLOSING);
    await userEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await expectShown("Practice · Fill in the blanks");
    expect(screen.queryByText(SESSION_COMPLETE_TITLE)).not.toBeInTheDocument();

    expectNoWrite();
    const [state, result] = onRunStateChange.mock.lastCall ?? [];
    expect(state?.attempts).toEqual([]);
    expect(state?.progress[FIRST_ID]).toMatchObject({
      status: "learning",
      dueAt: lockedVerse.dueAt,
      lastReviewedAt: lockedVerse.lastReviewedAt,
    });
    expect(result?.attempts).toEqual([]);

    // Leave mid-session, then start it again: same step, still nothing saved.
    await userEvent.type(await screen.findByLabelText("Your verse"), "The");
    unmount();
    renderPracticeMore();
    await expectShown("Practice · Fill in the blanks");
    await recite(PASSAGE_ONE);
    await expectShown(PRACTICE_ONLY_CLOSING);
    expectNoWrite();
  });

  /** The step's hint text at this many banked reps, as the card renders it. */
  function hintText(stage: number, reps: number): string {
    const wordCount = countVerseWords(PASSAGE_ONE);
    const hint = hintForProgress(stage, reps, wordCount);
    return maskVerseText(PASSAGE_ONE, hint.stage, {
      density: hint.density,
      seed: hint.seed,
    })
      .map((token) => token.text)
      .join("");
  }

  function shownHint(text: string): HTMLElement {
    return screen.getByText(
      (_content, element) =>
        element?.tagName === "P" && element.textContent === text,
    );
  }

  it("uses the hints of the last try of the day, and keeps them on Try again", async () => {
    // Fill in the blanks was cleared by its final pass, one rep to go.
    const required = requiredRepsFor(2, countVerseWords(PASSAGE_ONE));
    const lastTry = hintText(2, required - 1);
    expect(lastTry).not.toBe(hintText(2, 0));
    renderPracticeMore();

    await expectShown("Practice · Fill in the blanks");
    expect(shownHint(lastTry)).toBeInTheDocument();
    await recite(BAD_MISS);
    await userEvent.click(
      await screen.findByRole("button", { name: /Try again/ }),
    );
    await screen.findByLabelText("Your verse");
    expect(shownHint(lastTry)).toBeInTheDocument();
    await recite(PASSAGE_ONE);
    await userEvent.click(
      await screen.findByRole("button", { name: /Try again/ }),
    );
    await screen.findByLabelText("Your verse");
    expect(shownHint(lastTry)).toBeInTheDocument();
    expectNoWrite();
  });

  it("ends each result with Try again and Done, and Done leaves for where it started", async () => {
    const onExit = vi.fn();
    renderPracticeMore({ onExit });

    await recite(PASSAGE_ONE);
    await expectShown(PRACTICE_ONLY_CLOSING);
    const done = screen.getByRole("button", { name: "Done" });
    const tryAgain = screen.getByRole("button", { name: /Try again/ });
    expect(done).toHaveAttribute("data-variant", "outline");
    expect(tryAgain).toHaveAttribute("data-variant", "default");
    // Same order as the footer's other two-button results: secondary first.
    expect(done.nextElementSibling).toBe(tryAgain);
    expect(
      screen.queryByRole("button", { name: /Continue/ }),
    ).not.toBeInTheDocument();

    await userEvent.click(done);
    expect(onExit).toHaveBeenCalledTimes(1);
    expectNoWrite();
  });

  it("offers Done only on Practice more results, not on a not-due Memorized practice", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="practice"
          verses={[{ ...reviewingVerse, dueAt: getSessionNow() + 3 * DAY_MS }]}
          scopeLabel="Memory"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    await recite(PASSAGE_ONE);
    await screen.findByRole("button", { name: /Try again/ });
    expect(
      screen.queryByRole("button", { name: "Done" }),
    ).not.toBeInTheDocument();
  });

  it("practices First letters on a verse that cleared it today", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="practice"
          verses={[{ ...lockedVerse, learnStage: 2 }]}
          scopeLabel="Psalm 23:1"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    await expectShown("Practice · First letters");
  });
});
