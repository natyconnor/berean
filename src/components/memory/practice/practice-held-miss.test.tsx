import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { verseAttemptAccuracy } from "@/components/study/study-attempt-quality";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { diffWords } from "@/lib/diff-words";
import { formatDueDay } from "@/lib/memorize-plan";
import {
  NEED_A_REFRESHER_LABEL,
  NEED_A_REFRESHER_TOOLTIP,
  PRACTICE_ONLY_CLOSING,
  PRACTICE_PASS_EMOJI,
  PRACTICE_PASS_LINE,
  REFRESH_SAVE_ERROR,
  TRY_ANOTHER_REFRESHER_LABEL,
  refresherHeader,
} from "@/lib/memory-copy";
import { previewNextSchedule } from "@/lib/memory-schedule-preview";
import {
  DAY_MS,
  MASTERED_INTERVAL_DAYS,
  REVIEW_LAPSE_LEARN_STAGE,
  planVerseAttemptSchedule,
  type MemorySchedule,
  type VerseAttemptPlanInput,
} from "@/lib/memory-scheduler";
import {
  averageReviewAccuracy,
  groupReviewSessionAttempts,
  refresherResultCopy,
} from "@/lib/review-session-attempts";
import {
  BAD_MISS,
  CLOSE_MISS,
  FIRST_ID,
  HELD_ID,
  LEARN_AGAIN_LINE,
  PASSAGE_ONE,
  applyHeldVerse,
  getPassage,
  heldSchedule,
  holdVerse,
  psalm23,
  recordVerse,
  reviewingVerse,
  secondReviewingVerse,
  stillDueSchedule,
} from "@/test/practice-board-kit";

import {
  PracticeBoard,
  type PracticeRunState,
  type PracticeSessionResult,
} from "./practice-board";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/review", state: {} }),
}));

describe("PracticeBoard held first try", () => {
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

  async function holdColdMiss(answer: string) {
    const box = await screen.findByLabelText("Your verse");
    await userEvent.click(box);
    await userEvent.paste(answer);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const offer = await screen.findByRole("button", {
      name: NEED_A_REFRESHER_LABEL,
    });
    await waitFor(() => {
      expect(offer).toBeEnabled();
    });
    return offer;
  }

  function withinCard() {
    const card = document.querySelector('[data-slot="card"]');
    expect(card).toBeInstanceOf(HTMLElement);
    return within(card as HTMLElement);
  }

  it("holds a 70% miss with the S1 next-review line and no held copy", async () => {
    renderReview();
    const card = document.querySelector('[data-slot="card"]');
    expect(card).toBeTruthy();
    const before = within(card as HTMLElement).getByLabelText(
      /Progress to mastered: Memorized/,
    );
    const beforePct = Number(
      before.getAttribute("aria-label")?.match(/(\d+)%/)?.[1],
    );
    const offer = await holdColdMiss(CLOSE_MISS);
    expect(screen.getByText("So close! Just two words off.")).toBeVisible();
    const dateLine = screen.getByText(/^Next review /);
    expect(dateLine).toBeVisible();
    expect(dateLine.textContent).toMatch(/^Next review \S+\.$/);
    expect(screen.queryByText(/if you/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/held/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/not saved/i)).not.toBeInTheDocument();
    const after = within(card as HTMLElement).getByLabelText(
      /Progress to mastered: Memorized/,
    );
    const afterPct = Number(
      after.getAttribute("aria-label")?.match(/(\d+)%/)?.[1],
    );
    expect(afterPct).toBeLessThan(beforePct);
    expect(offer).toHaveFocus();
    expect(screen.getByRole("button", { name: /Continue/ })).toBeVisible();
    expect(recordVerse).not.toHaveBeenCalled();
    expect(holdVerse).toHaveBeenCalledTimes(1);
    expect(applyHeldVerse).not.toHaveBeenCalled();
  });

  it("gives a held miss under 60% its date, not a promise to come back sooner", async () => {
    renderReview();
    await holdColdMiss(BAD_MISS);
    expect(
      screen.getByText("You still need some work on this one."),
    ).toBeVisible();
    expect(
      screen.queryByText(/review it again sooner/),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/^Next review /)).toBeVisible();
    expect(
      screen.queryByText(/back to fill in the blanks/i),
    ).not.toBeInTheDocument();
    expect(
      withinCard().getByLabelText(/Progress to mastered: Memorized/),
    ).toBeInTheDocument();
    const labels = screen.getAllByLabelText(/Progress to mastered: Memorized/);
    expect(labels.length).toBeGreaterThanOrEqual(2);
    expect(
      new Set(labels.map((el) => el.getAttribute("aria-label"))).size,
    ).toBe(1);
  });

  it("slides a Mastered close miss to about 88% Memorized, then a pass returns 100%", async () => {
    const mastered = {
      ...reviewingVerse,
      status: "mastered" as const,
      intervalDays: MASTERED_INTERVAL_DAYS,
      stageReps: 0,
      consecutiveCorrect: 11,
      ease: 2.3,
    };
    recordVerse.mockResolvedValue({
      status: "mastered",
      learnStage: 3,
      stageReps: 0,
      ease: 2.3,
      intervalDays: MASTERED_INTERVAL_DAYS,
      dueAt: getSessionNow() + MASTERED_INTERVAL_DAYS * 24 * 60 * 60 * 1000,
      consecutiveCorrect: 11,
      lapses: 0,
      earlyReviewApplied: false,
    });
    renderReview({ verses: [mastered] });
    const before = withinCard().getByLabelText(
      /Progress to mastered: Mastered · 100%/,
    );
    expect(before).toBeInTheDocument();
    await holdColdMiss(CLOSE_MISS);
    const held = withinCard().getByLabelText(/Progress to mastered: Memorized/);
    expect(held.getAttribute("aria-label")).toMatch(/88%/);
    expect(held).toHaveAttribute("data-journey-motion", "slide");
    expect(
      screen.queryByLabelText(/Learning journey: Fill in the blanks/),
    ).not.toBeInTheDocument();
    const labels = screen.getAllByLabelText(/Progress to mastered: Memorized/);
    expect(
      new Set(labels.map((el) => el.getAttribute("aria-label"))).size,
    ).toBe(1);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    await waitFor(() => {
      expect(
        withinCard().getByLabelText(/Progress to mastered: Mastered · 100%/),
      ).toBeInTheDocument();
    });
  });

  it("slides a Mastered bad miss to about 63% Memorized, then a pass to about 75%", async () => {
    const now = getSessionNow();
    const mastered = {
      ...reviewingVerse,
      status: "mastered" as const,
      intervalDays: MASTERED_INTERVAL_DAYS,
      stageReps: 0,
      consecutiveCorrect: 11,
      ease: 2.3,
    };
    const pass = previewNextSchedule(
      {
        status: "mastered",
        learnStage: mastered.learnStage,
        stageReps: mastered.stageReps ?? 0,
        dueAt: mastered.dueAt ?? now,
        ease: mastered.ease,
        intervalDays: mastered.intervalDays,
        consecutiveCorrect: mastered.consecutiveCorrect,
        lapses: mastered.lapses,
        earlyReviewApplied: mastered.earlyReviewApplied,
      },
      {
        quality: "exact",
        accuracy: 100,
        mode: "review",
        now,
        wordCount: 9,
        refresherUsed: true,
        heldMissAccuracy: 40,
      },
    );
    expect(pass).not.toBeNull();
    recordVerse.mockResolvedValue(pass!);
    renderReview({ verses: [mastered] });
    await holdColdMiss(BAD_MISS);
    const held = withinCard().getByLabelText(/Progress to mastered: Memorized/);
    expect(held.getAttribute("aria-label")).toMatch(/63%/);
    expect(held).toHaveAttribute("data-journey-motion", "slide");
    expect(
      screen.queryByLabelText(/Learning journey: Fill in the blanks/),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    await waitFor(() => {
      expect(
        withinCard()
          .getByLabelText(/Progress to mastered: Memorized/)
          .getAttribute("aria-label"),
      ).toMatch(/75%/);
    });
  });

  function sideJourney(): HTMLElement {
    const heading = screen.getByText("Progress");
    const panel = heading.parentElement;
    expect(panel).toBeInstanceOf(HTMLElement);
    return within(panel as HTMLElement).getByLabelText(
      /Progress to mastered|Learning journey/,
    );
  }

  function fillWidth(bar: HTMLElement): number {
    const fill = bar.querySelector(".h-full");
    expect(fill).toBeInstanceOf(HTMLElement);
    return Number.parseFloat((fill as HTMLElement).style.width);
  }

  it("keeps the dropped side progress on refresher step 2 and rises on a pass", async () => {
    const now = getSessionNow();
    const mastered = {
      ...reviewingVerse,
      status: "mastered" as const,
      intervalDays: MASTERED_INTERVAL_DAYS,
      stageReps: 0,
      consecutiveCorrect: 11,
      ease: 2.3,
    };
    const pass = previewNextSchedule(
      {
        status: "mastered",
        learnStage: mastered.learnStage,
        stageReps: mastered.stageReps ?? 0,
        dueAt: mastered.dueAt ?? now,
        ease: mastered.ease,
        intervalDays: mastered.intervalDays,
        consecutiveCorrect: mastered.consecutiveCorrect,
        lapses: mastered.lapses,
        earlyReviewApplied: mastered.earlyReviewApplied,
      },
      {
        quality: "exact",
        accuracy: 100,
        mode: "review",
        now,
        wordCount: 9,
        refresherUsed: true,
        heldMissAccuracy: 40,
      },
    );
    expect(pass).not.toBeNull();
    recordVerse.mockResolvedValue(pass!);
    renderReview({ verses: [mastered] });
    await holdColdMiss(BAD_MISS);
    const droppedLabel = sideJourney().getAttribute("aria-label");
    expect(droppedLabel).toMatch(/Memorized/);
    expect(droppedLabel).toMatch(/63%/);
    expect(withinCard().getByLabelText(/Progress to mastered/)).toHaveAttribute(
      "aria-label",
      droppedLabel,
    );

    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
    const side = sideJourney();
    expect(side).toHaveAttribute("aria-label", droppedLabel);
    expect(within(side).getByText("Memorized")).toBeVisible();
    expect(within(side).getByText("63% to mastered")).toBeVisible();
    expect(within(side).queryByText("Mastered")).not.toBeInTheDocument();
    expect(within(side).queryByText("100%")).not.toBeInTheDocument();
    await waitFor(() => {
      expect(fillWidth(sideJourney())).toBe(63);
    });
    const droppedWidth = fillWidth(sideJourney());

    const step2 = screen.getByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(fillWidth(sideJourney())).toBeGreaterThanOrEqual(droppedWidth);
    await waitFor(() => {
      const sideLabel = sideJourney().getAttribute("aria-label");
      const headerLabel = withinCard()
        .getByLabelText(/Progress to mastered/)
        .getAttribute("aria-label");
      expect(sideLabel).toBe(headerLabel);
      expect(sideLabel).toMatch(/75%/);
      expect(fillWidth(sideJourney())).toBeGreaterThanOrEqual(droppedWidth);
    });
  });

  it("keeps saved side progress through a practice-only miss and pass", async () => {
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    const practice1 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
    const saved = sideJourney().getAttribute("aria-label");
    expect(saved).toBeTruthy();

    const practiceMiss = screen.getByLabelText("Your verse");
    await userEvent.click(practiceMiss);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(sideJourney()).toHaveAttribute("aria-label", saved);

    await userEvent.click(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    const again1 = await screen.findByLabelText("Your verse");
    await userEvent.click(again1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(sideJourney()).toHaveAttribute("aria-label", saved);
    const practicePass = await screen.findByLabelText("Your verse");
    await userEvent.click(practicePass);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(sideJourney()).toHaveAttribute("aria-label", saved);
  });

  it("drops to Fill in the blanks on a held bad miss with fewer than 3 banked", async () => {
    renderReview({
      verses: [
        {
          ...reviewingVerse,
          intervalDays: 1,
          stageReps: 1,
          consecutiveCorrect: 1,
        },
        secondReviewingVerse,
      ],
    });
    await holdColdMiss(BAD_MISS);
    expect(
      withinCard().getByLabelText(/Learning journey: Fill in the blanks/),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(LEARN_AGAIN_LINE);
    expect(screen.getByText(LEARN_AGAIN_LINE)).toBeVisible();
    expect(screen.queryByText(/struggling/)).toBeNull();
    expect(screen.queryByText(/^Next review /)).toBeNull();
  });

  it("applies the held miss once on Continue", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => {
      expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    });
    expect(applyHeldVerse).toHaveBeenCalledWith({
      heldId: HELD_ID,
    });
    expect(recordVerse).not.toHaveBeenCalled();
    await waitFor(() => {
      const [state] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.graded).toEqual([FIRST_ID]);
      expect(state?.attempts).toHaveLength(1);
    });
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["stays Memorized", "reviewing", true],
    ["drops to Learning", "learning", false],
  ] as const)(
    "offers summary Refresh after an applied close miss only when it %s (S9)",
    async (_, status, shown) => {
      applyHeldVerse.mockResolvedValue({
        applied: true,
        schedule: { ...heldSchedule, status },
      });
      renderReview({ verses: [reviewingVerse] });
      await holdColdMiss(CLOSE_MISS);
      await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
      expect(await screen.findByText("All caught up!")).toBeVisible();
      const refresh = screen.queryByRole("button", {
        name: "Refresh Psalm 23:1",
      });
      if (shown) expect(refresh).toBeVisible();
      else expect(refresh).not.toBeInTheDocument();
    },
  );

  it("applies the held miss once on Back", async () => {
    const onExit = vi.fn();
    renderReview({ onExit });
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    expect(onExit).toHaveBeenCalled();
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    expect(recordVerse).not.toHaveBeenCalled();
  });

  it("applies the held miss once on unmount and pagehide", async () => {
    const first = renderReview();
    await holdColdMiss(CLOSE_MISS);
    first.unmount();
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);

    applyHeldVerse.mockClear();
    const second = renderReview();
    await holdColdMiss(CLOSE_MISS);
    window.dispatchEvent(new Event("pagehide"));
    await waitFor(() => {
      expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    });
    second.unmount();
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);
  });

  it("shows no leave line on an after-miss refresher and applies the held miss on Back", async () => {
    renderReview();
    const offer = await holdColdMiss(CLOSE_MISS);
    await userEvent.click(offer);
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    const step1 = screen.getByLabelText("Your verse");
    expect(step1).toHaveFocus();
    expect(step1.getAttribute("aria-describedby") ?? "").not.toMatch(/leave/);

    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);
  });

  it("records the held try's accuracy when Back applies it mid-refresher", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    const offer = await holdColdMiss(CLOSE_MISS);
    await userEvent.click(offer);
    // The refresher's empty answer box must not stand in for the held try.
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();

    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    await waitFor(() => {
      const [state] = onRunStateChange.mock.lastCall ?? [];
      expect(state?.attempts.map((attempt) => attempt.accuracy)).toEqual([
        verseAttemptAccuracy(diffWords(CLOSE_MISS, PASSAGE_ONE)),
      ]);
    });
  });

  it("never shows the leave line on a pre-try refresher", async () => {
    renderReview();
    await userEvent.click(
      await screen.findByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    await waitFor(() => {
      expect(screen.getByText(refresherHeader(1))).toBeVisible();
    });
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    expect(applyHeldVerse).not.toHaveBeenCalled();
    expect(holdVerse).not.toHaveBeenCalled();
  });

  it("replaces the held miss with a From memory pass and keeps the current gap", async () => {
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledWith(
        expect.objectContaining({
          replaceHeldId: HELD_ID,
          refresherUsed: true,
        }),
      );
    });
    expect(applyHeldVerse).not.toHaveBeenCalled();
  });

  it("shows the refresher result line next to the bar and date after a close miss then a pass", async () => {
    const missAccuracy = verseAttemptAccuracy(
      diffWords(CLOSE_MISS, PASSAGE_ONE),
    );
    renderReview({ verses: [reviewingVerse] });
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    const line = await screen.findByText(
      `${missAccuracy}% → 100% · Refresher used`,
    );
    const row = line.closest("li");
    expect(row).toBeTruthy();
    expect(
      within(row as HTMLElement).getByLabelText(/Progress to mastered/),
    ).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(/^Next review /)).toBeVisible();
    expect(screen.queryByText(/reps/i)).not.toBeInTheDocument();
    // The last try passed: no summary Refresh (S9).
    expect(
      screen.queryByRole("button", { name: /^Refresh / }),
    ).not.toBeInTheDocument();
  });

  /**
   * Answers each counted try the way `recordAttempt` does: the real scheduler
   * on `saved`, with the held miss's score when the try replaces it.
   */
  function scheduleLikeServer(saved: MemorySchedule) {
    recordVerse.mockImplementation((args) => {
      const held = holdVerse.mock.lastCall?.[0];
      return Promise.resolve(
        planVerseAttemptSchedule(saved, {
          ...args,
          heldMissAccuracy: args.replaceHeldId ? held?.accuracy : undefined,
        }).next,
      );
    });
  }

  /** A 1-day gap: no review steps banked yet, so a bad miss lapses it. */
  const shortGapSchedule = { ...stillDueSchedule, intervalDays: 1 };

  /** Held miss, refresher, then a From memory try, left on its result. */
  async function refresherFromMemory(
    saved: MemorySchedule,
    miss: string,
    fromMemory: string,
  ) {
    scheduleLikeServer(saved);
    renderReview({ verses: [{ ...reviewingVerse, ...saved }] });
    await holdColdMiss(miss);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(fromMemory);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalledWith(
        expect.objectContaining({ replaceHeldId: HELD_ID }),
      );
    });
    const [args] = recordVerse.mock.lastCall as [VerseAttemptPlanInput];
    return { result: await screen.findByRole("status"), args };
  }

  /** Continue from the From memory result to the summary's row. */
  async function continueToSummaryRow() {
    await userEvent.click(
      await screen.findByRole("button", { name: /^Continue/ }),
    );
    const line = await screen.findByText(/· Refresher used$/);
    return line.closest("li") as HTMLElement;
  }

  it("dates the row from the schedule the counted pass saved", async () => {
    // A close miss, then a pass, keeps the 5-day gap from today.
    const { args } = await refresherFromMemory(
      stillDueSchedule,
      CLOSE_MISS,
      PASSAGE_ONE,
    );
    const saved = planVerseAttemptSchedule(stillDueSchedule, {
      ...args,
      heldMissAccuracy: verseAttemptAccuracy(
        diffWords(CLOSE_MISS, PASSAGE_ONE),
      ),
    }).next;
    expect(saved.status).toBe("reviewing");
    const row = await continueToSummaryRow();
    expect(
      within(row).getByText(
        `Next review ${formatDueDay(saved.dueAt, getSessionNow())}`,
      ),
    ).toBeVisible();
    expect(within(row).queryByText("Next review today")).toBeNull();
    expect(within(row).queryByText(LEARN_AGAIN_LINE)).toBeNull();
  });

  it.each([
    // John 11:35: a bad miss, then a 100% refresher, drops it to Learning.
    ["a bad miss then a pass", BAD_MISS, PASSAGE_ONE],
    // Matthew 6:33: a From memory miss after the refresher.
    ["a miss then a miss", CLOSE_MISS, BAD_MISS],
  ])(
    "says a lapsed result and row will be learned again after %s",
    async (_, miss, fromMemory) => {
      const { result } = await refresherFromMemory(
        shortGapSchedule,
        miss,
        fromMemory,
      );
      expect(within(result).getByText(LEARN_AGAIN_LINE)).toBeVisible();
      expect(result).not.toHaveTextContent(/struggling/);
      expect(result).not.toHaveTextContent(/Next review/);
      const row = await continueToSummaryRow();
      expect(within(row).getByText(LEARN_AGAIN_LINE)).toBeVisible();
      expect(within(row).queryByText(/struggling/)).toBeNull();
      expect(within(row).queryByText(/Next review/)).toBeNull();
    },
  );

  it("replaces the held miss with a From memory miss and offers practice", async () => {
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(
      await screen.findByText("You still need some work on this one."),
    ).toBeVisible();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    const continueButton = screen.getByRole("button", { name: /Continue/ });
    expect(continueButton).toHaveFocus();
    expect(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).toBeVisible();
    expect(recordVerse).toHaveBeenCalledWith(
      expect.objectContaining({
        replaceHeldId: HELD_ID,
        refresherUsed: true,
      }),
    );
  });

  it("keeps the held miss when step 2 fails, then Back applies it", async () => {
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockRejectedValueOnce(new Error("offline"));
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Back to Memory/ }),
    );
    expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    const recordCalls = recordVerse.mock.calls;
    expect(recordCalls.some((call) => call[0]?.replaceHeldId)).toBe(true);
  });

  it("gives the result and the summary row one learned percent after a counted miss (#395)", async () => {
    // Matthew 6:33, 19 words: Challenge 0 is 5 of 12 reps (42%), not the
    // short-verse 4 of 10 (40%).
    const longVerse =
      "But seek first the kingdom of God and his righteousness, and all these things will be added to you.";
    getPassage.mockResolvedValue({
      ...psalm23,
      verses: [{ number: 1, text: longVerse }, psalm23.verses[1]],
    });
    recordVerse.mockResolvedValueOnce(stillDueSchedule).mockResolvedValueOnce({
      ...stillDueSchedule,
      status: "learning",
      learnStage: REVIEW_LAPSE_LEARN_STAGE,
      intervalDays: 0,
      dueAt: getSessionNow() + DAY_MS,
    });
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await holdColdMiss(BAD_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(longVerse);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    // The result bar on the card.
    await waitFor(() => {
      expect(
        withinCard().getByLabelText(/^Learning journey: /),
      ).toHaveAttribute(
        "aria-label",
        "Learning journey: Fill in the blanks · 42%",
      );
    });
    // The summary row gets the same word count with its schedule.
    const [state] = onRunStateChange.mock.lastCall ?? [];
    const [row] = groupReviewSessionAttempts(state?.attempts ?? []);
    expect(row?.schedule).toMatchObject({
      status: "learning",
      learnStage: REVIEW_LAPSE_LEARN_STAGE,
      stageReps: 0,
    });
    expect(row?.wordCount).toBe(19);
  });

  it("runs a later round as practice only", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    const practice1 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice1);
    await userEvent.paste(PASSAGE_ONE);
    await waitFor(() => {
      expect(practice1).toHaveValue(PASSAGE_ONE);
    });
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const practice2 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice2);
    await userEvent.paste(PASSAGE_ONE);
    await waitFor(() => {
      expect(practice2).toHaveValue(PASSAGE_ONE);
    });
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const practicePassBanner = await screen.findByRole("status");
    expect(practicePassBanner).toHaveTextContent(PRACTICE_PASS_LINE);
    expect(practicePassBanner).toHaveTextContent(PRACTICE_PASS_EMOJI);
    expect(practicePassBanner).toHaveTextContent("100% correct");
    expect(practicePassBanner).not.toHaveTextContent("Perfect!");
    expect(screen.queryByText("🎉")).not.toBeInTheDocument();
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
    // A 100% practice pass leaves only Continue.
    expect(
      screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus();
    const [state] = onRunStateChange.mock.lastCall ?? [];
    const missAccuracy = verseAttemptAccuracy(
      diffWords(CLOSE_MISS, PASSAGE_ONE),
    );
    const badAccuracy = verseAttemptAccuracy(diffWords(BAD_MISS, PASSAGE_ONE));
    expect(state?.attempts).toHaveLength(3);
    expect(state?.attempts?.[0]?.refresherUsed).toBeUndefined();
    expect(state?.attempts?.[1]?.refresherUsed).toBe(true);
    // Try another's From memory ends the row, but only as practice.
    expect(state?.attempts?.[2]).toMatchObject({
      accuracy: 100,
      displayOnly: true,
    });
    const [row] = groupReviewSessionAttempts(state?.attempts ?? []);
    expect(refresherResultCopy(row?.accuracies ?? [])).toBe(
      `${missAccuracy}% → 100% · Refresher used`,
    );
    expect(averageReviewAccuracy(state?.attempts ?? [])).toBe(
      Math.round((missAccuracy + badAccuracy) / 2),
    );
    expect(row?.countedAccuracy).toBe(badAccuracy);
  });

  async function reachPracticeFromMemory() {
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    );
    const practice1 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice1);
    await userEvent.paste(PASSAGE_ONE);
    await waitFor(() => {
      expect(practice1).toHaveValue(PASSAGE_ONE);
    });
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    return screen.getByLabelText("Your verse");
  }

  async function tryAnotherFromMemory() {
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const step2 = await screen.findByLabelText("Your verse");
    await userEvent.click(step2);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const tryAnother = await screen.findByRole("button", {
      name: TRY_ANOTHER_REFRESHER_LABEL,
    });
    // The counted From memory try saved.
    const counted = recordVerse.mock.calls;
    expect(counted.at(-1)?.[0]).toMatchObject({ refresherUsed: true });
    recordVerse.mockClear();
    await userEvent.click(tryAnother);
    const practice1 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice1);
    await userEvent.paste(PASSAGE_ONE);
    await waitFor(() => {
      expect(practice1).toHaveValue(PASSAGE_ONE);
    });
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    const practice2 = await screen.findByLabelText("Your verse");
    await userEvent.click(practice2);
    await userEvent.paste(PASSAGE_ONE);
    await waitFor(() => {
      expect(practice2).toHaveValue(PASSAGE_ONE);
    });
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
  }

  it("saves nothing from Try another on a verse still in review", async () => {
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await tryAnotherFromMemory();
    expect(recordVerse).not.toHaveBeenCalled();
    const [state] = onRunStateChange.mock.lastCall ?? [];
    expect(state?.attempts?.at(-1)).toMatchObject({
      accuracy: 100,
      displayOnly: true,
    });
  });

  it("saves nothing from Try another after a lapse to Learning", async () => {
    recordVerse.mockResolvedValue({
      ...stillDueSchedule,
      status: "learning",
      stageReps: 1,
      lapses: 1,
    });
    const onRunStateChange =
      vi.fn<(state: PracticeRunState, result: PracticeSessionResult) => void>();
    renderReview({ onRunStateChange });
    await tryAnotherFromMemory();
    // No learn rep, schedule, or chart point from a practice round.
    expect(recordVerse).not.toHaveBeenCalled();
    expect(screen.queryByText(/Next review/)).not.toBeInTheDocument();
    const [state] = onRunStateChange.mock.lastCall ?? [];
    expect(state?.attempts?.at(-1)).toMatchObject({
      accuracy: 100,
      displayOnly: true,
    });
  });

  it("shows practice pass copy at 90% instead of the score line", async () => {
    renderReview();
    const practice2 = await reachPracticeFromMemory();
    await userEvent.click(practice2);
    await userEvent.paste("The Lord is my shepherd I shall not eat");
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const banner = await screen.findByRole("status");
    expect(banner).toHaveTextContent(PRACTICE_PASS_LINE);
    expect(banner).toHaveTextContent(PRACTICE_PASS_EMOJI);
    expect(banner).not.toHaveTextContent("Almost perfect!");
    expect(banner).not.toHaveTextContent("So close!");
    expect(screen.queryByText("🙌")).not.toBeInTheDocument();
    expect(screen.getByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    // Under 100%, practice still offers another refresher.
    expect(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).toBeVisible();
  });

  it("keeps the miss line plus the practice-only line at 70%", async () => {
    renderReview();
    const practice2 = await reachPracticeFromMemory();
    await userEvent.click(practice2);
    await userEvent.paste(CLOSE_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    const banner = await screen.findByRole("status");
    expect(banner).toHaveTextContent("So close! Just two words off.");
    expect(banner).not.toHaveTextContent(PRACTICE_PASS_LINE);
    expect(screen.getByText(PRACTICE_ONLY_CLOSING)).toBeVisible();
    expect(
      screen.getByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).toBeVisible();
  });

  it("shows no leave line on either after-miss step", async () => {
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
    expect(await screen.findByText(refresherHeader(1))).toBeVisible();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    const step1 = await screen.findByLabelText("Your verse");
    await userEvent.click(step1);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole("button", { name: /Continue/ }),
    );
    expect(await screen.findByText(refresherHeader(2))).toBeVisible();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
    const step2 = screen.getByLabelText("Your verse");
    expect(step2.getAttribute("aria-describedby") ?? "").not.toMatch(/leave/);
    await userEvent.click(step2);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(
      screen.queryByText("If you leave now, your first try counts."),
    ).not.toBeInTheDocument();
  });

  it("previews the held miss date and bar without saving, matching Continue", async () => {
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    const now = getSessionNow();
    const preview = previewNextSchedule(
      {
        status: "reviewing",
        learnStage: reviewingVerse.learnStage,
        stageReps: reviewingVerse.stageReps ?? 0,
        dueAt: reviewingVerse.dueAt ?? now,
        ease: reviewingVerse.ease,
        intervalDays: reviewingVerse.intervalDays,
        consecutiveCorrect: reviewingVerse.consecutiveCorrect,
        lapses: reviewingVerse.lapses,
        earlyReviewApplied: reviewingVerse.earlyReviewApplied,
      },
      {
        quality: "close",
        accuracy: 70,
        mode: "review",
        now,
        wordCount: 9,
      },
    );
    expect(preview).not.toBeNull();
    expect(
      screen.getByText(`Next review ${formatDueDay(preview!.dueAt, now)}.`),
    ).toBeVisible();
    expect(recordVerse).not.toHaveBeenCalled();
    expect(applyHeldVerse).not.toHaveBeenCalled();
    applyHeldVerse.mockResolvedValueOnce({
      applied: true,
      schedule: preview,
    });
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => {
      expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    });
  });

  it("does not open the Need a refresher? tooltip on auto-focus", async () => {
    renderReview();
    const offer = await holdColdMiss(CLOSE_MISS);
    expect(offer).toHaveFocus();
    const tip = screen.getByText(NEED_A_REFRESHER_TOOLTIP);
    expect(tip).toHaveClass("sr-only");
    expect(offer.getAttribute("aria-describedby") ?? "").toContain(tip.id);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(offer).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      NEED_A_REFRESHER_TOOLTIP,
    );
  });

  it("after a 40% miss, a refresher pass stays Memorized two steps back", async () => {
    const tomorrow = getSessionNow() + 24 * 60 * 60 * 1000;
    recordVerse.mockResolvedValue({
      status: "reviewing",
      learnStage: 3,
      stageReps: 0,
      ease: 2.3,
      intervalDays: 1,
      dueAt: tomorrow,
      consecutiveCorrect: 0,
      lapses: 0,
      earlyReviewApplied: false,
    });
    renderReview();
    await holdColdMiss(BAD_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    expect(screen.getByText("Next review tomorrow.")).toBeVisible();
    await waitFor(() => {
      expect(
        withinCard().getByLabelText(/Progress to mastered: Memorized/),
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: TRY_ANOTHER_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
    expect(REVIEW_LAPSE_LEARN_STAGE).toBe(2);
  });

  it("disables the offer and shows Saving... while Continue applies the held miss", async () => {
    let release: (value: {
      applied: boolean;
      schedule: typeof heldSchedule;
    }) => void = () => {};
    applyHeldVerse.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByRole("button", { name: /Saving/ })).toBeVisible();
    expect(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).toBeDisabled();
    release({ applied: true, schedule: heldSchedule });
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
  });

  it("focuses Try again on a held Continue save error, then Continue after a successful retry", async () => {
    applyHeldVerse
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ applied: true, schedule: heldSchedule });
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    const retry = await screen.findByRole("button", { name: /Try again/ });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      REFRESH_SAVE_ERROR,
    );
    expect(retry).toHaveFocus();
    expect(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).toBeEnabled();
    await userEvent.click(retry);
    expect(await screen.findByText("Verse 2 of 2")).toBeInTheDocument();
    expect(applyHeldVerse).toHaveBeenCalledTimes(2);
  });

  it("focuses Continue after a successful retry of a counted step 2 save", async () => {
    recordVerse
      .mockResolvedValueOnce(stillDueSchedule)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(heldSchedule);
    renderReview();
    await holdColdMiss(CLOSE_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    const retry = await screen.findByRole("button", { name: /Try again/ });
    expect(retry).toHaveFocus();
    await userEvent.click(retry);
    const continueButton = await screen.findByRole("button", {
      name: /Continue/,
    });
    expect(continueButton).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a 3-banked bad miss at 0% Memorized after Continue", async () => {
    renderReview({
      verses: [
        {
          ...reviewingVerse,
          intervalDays: 2,
          stageReps: 1,
          consecutiveCorrect: 3,
        },
      ],
    });
    await holdColdMiss(BAD_MISS);
    expect(
      withinCard().getByLabelText(/Progress to mastered: Memorized · 0%/),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Learning journey: Fill in the blanks/),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await waitFor(() => {
      expect(applyHeldVerse).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps a 0-banked close miss at 0% Memorized with the sky start mark", async () => {
    renderReview({
      verses: [
        {
          ...reviewingVerse,
          intervalDays: 1,
          stageReps: 0,
          consecutiveCorrect: 0,
        },
      ],
    });
    await holdColdMiss(CLOSE_MISS);
    expect(
      withinCard().getByLabelText(/Progress to mastered: Memorized · 0%/),
    ).toBeInTheDocument();
    expect(withinCard().getByText("0% to mastered")).toBeVisible();
    expect(screen.getByText(/^Next review /)).toBeVisible();
    expect(
      screen.queryByLabelText(/Learning journey: Fill in the blanks/),
    ).not.toBeInTheDocument();
  });

  it("after a bad miss with two banked, a refresher pass lands at 0% Memorized", async () => {
    recordVerse.mockResolvedValue({
      status: "reviewing",
      learnStage: 3,
      stageReps: 0,
      ease: 2.3,
      intervalDays: 1,
      dueAt: getSessionNow() + 24 * 60 * 60 * 1000,
      consecutiveCorrect: 0,
      lapses: 1,
      earlyReviewApplied: false,
    });
    renderReview({
      verses: [
        {
          ...reviewingVerse,
          intervalDays: 1,
          stageReps: 2,
          consecutiveCorrect: 2,
        },
      ],
    });
    await holdColdMiss(BAD_MISS);
    expect(
      withinCard().getByLabelText(/Learning journey: Fill in the blanks/),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    const bar = withinCard().getByLabelText(
      /Progress to mastered: Memorized · 0%/,
    );
    expect(bar).toBeInTheDocument();
    expect(bar).toHaveAttribute("data-journey-motion", "fade");
  });

  it("after a bad miss with one banked, a refresher pass stays in Learning", async () => {
    recordVerse.mockResolvedValue({
      status: "learning",
      learnStage: REVIEW_LAPSE_LEARN_STAGE,
      stageReps: 0,
      ease: 2.1,
      intervalDays: 0,
      dueAt: getSessionNow(),
      consecutiveCorrect: 0,
      lapses: 1,
      earlyReviewApplied: false,
    });
    renderReview({
      verses: [
        {
          ...reviewingVerse,
          intervalDays: 1,
          stageReps: 1,
          consecutiveCorrect: 1,
        },
      ],
    });
    await holdColdMiss(BAD_MISS);
    await userEvent.click(
      screen.getByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    );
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
    expect(
      withinCard().getByLabelText(/Learning journey: Fill in the blanks/),
    ).toBeInTheDocument();
  });

  it("does not hold a Learning miss", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PracticeBoard
          kind="learning"
          verses={[{ ...reviewingVerse, status: "learning", learnStage: 3 }]}
          scopeLabel="Memory"
          onExit={() => {}}
        />
      </TooltipProvider>,
    );
    const box = await screen.findByLabelText("Your verse");
    await userEvent.click(box);
    await userEvent.paste(BAD_MISS);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await waitFor(() => {
      expect(recordVerse).toHaveBeenCalled();
    });
    expect(holdVerse).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: NEED_A_REFRESHER_LABEL }),
    ).not.toBeInTheDocument();
  });
});
