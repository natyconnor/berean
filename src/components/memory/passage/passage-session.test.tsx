import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import { PASSAGE_STEP_IN_PROGRESS_KEY } from "@/lib/passage-step-resume";
import {
  checkAndScore,
  checkAnswer,
  clickButton,
  FULL,
  holdAttempt,
  introduceNext,
  markCelebrated,
  memorized,
  mockMemorizedSaves,
  mockPassageSession,
  notePracticeRecital,
  PACK_ID,
  PASSAGE_ONE,
  passageView,
  piece,
  practicedDueView,
  recordAttempt,
  renderSession,
  savedDue,
  WEAK_TWO,
} from "@/test/passage-session-kit";

import {
  BUDGET_EXHAUSTED_COPY,
  CONNECT_COPY,
  CONNECT_RECITE_LABEL,
  CONNECT_TITLE,
  DONE_FOR_NOW_LABEL,
  FRONTIER_LOCKED_COPY,
  NEXT_VERSE_PROMPT_COPY,
  PRACTICE_WHAT_YOU_KNOW_LABEL,
  SECTION_COMPLETE_COPY,
  SECTION_RECITE_LABEL,
  WARMUP_PROMPT_COPY,
  WARMUP_SKIP_LABEL,
} from "./passage-session-model";
import { PassageSession } from "./passage-session";

/*
 * What every passage session shares: the header and leaving, resuming after a
 * reload, the by-heart moment, and Learn handing over to Review. Each session
 * has its own suite beside it.
 */

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/pack_1/review", state: {} }),
}));

describe("PassageSession", () => {
  beforeEach(mockPassageSession);

  it("resumes the due verse after a reload mid-step", async () => {
    sessionStorage.setItem(
      PASSAGE_STEP_IN_PROGRESS_KEY,
      JSON.stringify({ packId: PACK_ID, origin: performance.timeOrigin - 1 }),
    );
    renderSession(practicedDueView());

    expect(
      screen.getByRole("status", { name: "Session phase: First letters" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Session phase: Warm up" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByText("Type what you remember"),
    ).toBeInTheDocument();
  });

  it("opens with a warm-up when reopening a passage practiced earlier today", () => {
    renderSession(
      practicedDueView({ lastSessionAt: getSessionNow() - 60_000 }),
    );

    expect(
      screen.getByRole("status", { name: "Session phase: Warm up" }),
    ).toBeInTheDocument();
    expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Session phase: First letters" }),
    ).not.toBeInTheDocument();
  });

  /** Skip warm-up, so the day's step starts. */
  async function startDayStep() {
    await userEvent.click(
      await screen.findByRole("button", { name: WARMUP_SKIP_LABEL }),
    );
  }

  it("leaves no in-progress marker during warm-up, so a reload restarts it", async () => {
    const first = renderSession(practicedDueView());
    expect(
      screen.getByRole("status", { name: "Session phase: Warm up" }),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).toBeNull();

    first.unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    renderSession(practicedDueView());

    expect(
      screen.getByRole("status", { name: "Session phase: Warm up" }),
    ).toBeInTheDocument();
    expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
  });

  it("marks the step in progress once warm-up is skipped", async () => {
    renderSession(practicedDueView());
    await startDayStep();

    expect(
      screen.getByRole("status", { name: "Session phase: First letters" }),
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).not.toBeNull();
  });

  it("clears the in-progress marker when the learner leaves", async () => {
    const onExit = vi.fn();
    renderSession(practicedDueView(), onExit);
    await startDayStep();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).not.toBeNull();

    await userEvent.click(
      screen.getByRole("button", { name: "Back to Memory" }),
    );

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).toBeNull();
  });

  it("clears the in-progress marker when the learner goes Home", async () => {
    const onExit = vi.fn();
    render(
      <TooltipProvider delayDuration={0}>
        <PassageSession
          packId={PACK_ID}
          view={practicedDueView()}
          packName="Psalm 23"
          onExit={onExit}
          backLabel="Back to John 3"
          exitHref="/passage/John-3"
        />
      </TooltipProvider>,
    );
    await startDayStep();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).not.toBeNull();

    await userEvent.click(screen.getByRole("link", { name: "Go to Memory" }));

    expect(onExit).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).toBeNull();
  });

  it("shows Go to Memory when Back does not go to Memory", () => {
    render(
      <TooltipProvider delayDuration={0}>
        <PassageSession
          packId={PACK_ID}
          view={practicedDueView()}
          packName="Psalm 23"
          onExit={() => {}}
          backLabel="Back to John 3"
          exitHref="/passage/John-3"
        />
      </TooltipProvider>,
    );

    expect(
      screen.getByRole("button", { name: "Back to John 3" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Memory" })).toHaveAttribute(
      "href",
      "/memory",
    );
  });

  it("hides Go to Memory when Back already goes to Memory", () => {
    renderSession(practicedDueView());

    expect(
      screen.getByRole("button", { name: "Back to Memory" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Go to Memory" }),
    ).not.toBeInTheDocument();
  });

  it("shows the warm-up after leaving without Back and opening on a later page load", async () => {
    const { unmount } = renderSession(practicedDueView());
    await startDayStep();
    expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).not.toBeNull();

    unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));

    const leftover = sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY);
    if (leftover) {
      const parsed = JSON.parse(leftover) as { packId: string; origin: number };
      sessionStorage.setItem(
        PASSAGE_STEP_IN_PROGRESS_KEY,
        JSON.stringify({
          packId: parsed.packId,
          origin: performance.timeOrigin - 1,
        }),
      );
    }

    renderSession(practicedDueView());

    expect(
      screen.getByRole("status", { name: "Session phase: Warm up" }),
    ).toBeInTheDocument();
    expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Session phase: First letters" }),
    ).not.toBeInTheDocument();
  });

  it("still resumes after a reload when StrictMode remounts the session", () => {
    sessionStorage.setItem(
      PASSAGE_STEP_IN_PROGRESS_KEY,
      JSON.stringify({ packId: PACK_ID, origin: performance.timeOrigin - 1 }),
    );
    render(
      <StrictMode>
        <TooltipProvider delayDuration={0}>
          <PassageSession
            packId={PACK_ID}
            view={practicedDueView()}
            packName="Psalm 23"
            onExit={() => {}}
          />
        </TooltipProvider>
      </StrictMode>,
    );

    expect(
      screen.getByRole("status", { name: "Session phase: First letters" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Session phase: Warm up" }),
    ).not.toBeInTheDocument();
  });

  it("marks a newly finished passage with the by-heart moment once", async () => {
    const onExit = vi.fn();
    recordAttempt.mockResolvedValue(
      passageView([piece(0, "solid", { learnStage: 3 })], {
        status: "reviewing",
        needsCelebration: true,
      }),
    );

    renderSession(
      passageView([piece(0, "learning", { learnStage: 3, stageReps: 1 })], {
        createdAt: getSessionNow() - 2 * DAY_MS,
      }),
      onExit,
    );

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    // The result that finished it stays up first.
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(markCelebrated).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    const moment = await screen.findByRole("dialog", {
      name: "You can say all of Psalm 23 by heart.",
    });
    expect(moment).toHaveTextContent("1 verse · 3 days");
    expect(moment).toHaveTextContent(PASSAGE_ONE);
    expect(markCelebrated).toHaveBeenCalledTimes(1);
    expect(markCelebrated).toHaveBeenCalledWith({
      packId: PACK_ID,
    });

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(markCelebrated).toHaveBeenCalledTimes(1);
  });

  it("skips the moment for a passage already celebrated", async () => {
    recordAttempt.mockResolvedValue(
      passageView([piece(0, "solid", { learnStage: 3 })], {
        status: "reviewing",
        celebratedAt: getSessionNow() - DAY_MS,
      }),
    );

    renderSession(
      passageView([piece(0, "learning", { learnStage: 3, stageReps: 1 })]),
    );

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    await screen.findByText("Perfect!");
    await userEvent.click(screen.getByRole("button", { name: /Continue/ }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(markCelebrated).not.toHaveBeenCalled();
  });

  it("hands over to a review in place, keeping the header and side column", async () => {
    recordAttempt.mockResolvedValue(
      passageView([piece(0, "solid", { learnStage: 3 })], {
        status: "reviewing",
        celebratedAt: getSessionNow() - DAY_MS,
      }),
    );
    renderSession(
      passageView([piece(0, "learning", { learnStage: 3, stageReps: 1 })]),
      undefined,
      { aside: <input aria-label="Side column" /> },
    );
    const aside = screen.getByLabelText("Side column");
    const header = screen.getByRole("banner");

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await clickButton(/Check answer/);
    // The learned verse's own result stays up until Continue.
    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.getByText("Psalm 23:1")).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Session phase: Recite it all" }),
    ).toBeInTheDocument();

    await clickButton(/Continue/);
    expect(
      await screen.findByText("Recite the whole passage from memory"),
    ).toBeInTheDocument();
    const box = screen.getByLabelText("Your recited passage");
    await waitFor(() => expect(box).toHaveFocus());
    expect(box).toHaveValue("");
    // Neither was remounted, so its scroll position and state carry over.
    expect(screen.getByLabelText("Side column")).toBe(aside);
    expect(screen.getByRole("banner")).toBe(header);
    expect(introduceNext).not.toHaveBeenCalled();
    expect(recordAttempt).toHaveBeenCalledTimes(1);
  });

  describe("a passage finished on another device while open here", () => {
    /** Finish the warm-up here, whose save finds the passage Memorized. */
    async function warmUpToRecital(dueAt: number, onExit?: () => void) {
      mockMemorizedSaves();
      recordAttempt.mockResolvedValue(
        passageView(memorized(), {
          status: "reviewing",
          dueAt,
          celebratedAt: getSessionNow() - 1,
        }),
      );
      const now = getSessionNow();
      renderSession(
        passageView(
          [
            piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
            piece(1, "attached", { learnStage: 2, dueAt: now }),
          ],
          { dueAt: now - 1, lastSessionAt: now - 60_000 },
        ),
        onExit,
      );
      expect(
        screen.getByRole("status", { name: "Session phase: Warm up" }),
      ).toBeInTheDocument();
      await checkAndScore(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Recite the whole passage from memory");
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      recordAttempt.mockClear();
    }

    it("saves a missed recital as practice only when it isn't due", async () => {
      const onExit = vi.fn();
      await warmUpToRecital(savedDue(), onExit);
      holdAttempt.mockRejectedValue(new Error("This try cannot be held."));

      await checkAnswer(WEAK_TWO);
      expect(await screen.findByText(/65% correct/)).toBeInTheDocument();
      expect(
        await screen.findByText(
          "This was just practice, so your progress didn't change.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/Couldn't save your result/),
      ).not.toBeInTheDocument();
      expect(notePracticeRecital).toHaveBeenCalledTimes(1);

      await clickButton(/Continue/);
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(holdAttempt).not.toHaveBeenCalled();
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("still holds a missed recital for a refresher when it is due", async () => {
      await warmUpToRecital(getSessionNow() - 1);

      await checkAnswer(WEAK_TWO);
      expect(
        await screen.findByRole("button", { name: /refresher/ }),
      ).toBeInTheDocument();
      expect(holdAttempt).toHaveBeenCalledTimes(1);
      expect(notePracticeRecital).not.toHaveBeenCalled();
    });
  });

  it("shows a missed by-heart moment when the session reopens", async () => {
    const onExit = vi.fn();
    renderSession(
      passageView([piece(0, "solid", { learnStage: 3 })], {
        status: "reviewing",
        needsCelebration: true,
      }),
      onExit,
    );

    const moment = await screen.findByRole("dialog", {
      name: "You can say all of Psalm 23 by heart.",
    });
    expect(moment).toHaveTextContent(PASSAGE_ONE);
    expect(markCelebrated).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(onExit).not.toHaveBeenCalled();
    expect(markCelebrated).toHaveBeenCalledTimes(1);
  });

  it("never shows the moment for an older passage without the flag", async () => {
    renderSession(
      passageView([piece(0, "solid", { learnStage: 3 })], {
        status: "reviewing",
      }),
    );

    await screen.findByText("Recite the whole passage from memory");
    await screen.findByRole("textbox");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(markCelebrated).not.toHaveBeenCalled();
  });

  it("uses plain language for the remaining session copy", () => {
    expect(DONE_FOR_NOW_LABEL).toBe("That's enough for today");
    expect(FRONTIER_LOCKED_COPY).toBe(
      "Today's new verses are in. Tomorrow we'll start with a quick recite, then add more.",
    );
    expect(FRONTIER_LOCKED_COPY).not.toMatch(/rope|set for today/i);
    expect(BUDGET_EXHAUSTED_COPY).toBe(
      "That's 5 new verses today, a good day's work. Tomorrow you'll add the next ones.",
    );
    expect(NEXT_VERSE_PROMPT_COPY).toMatch(/down for the day/);
    expect(NEXT_VERSE_PROMPT_COPY).not.toMatch(/rope|frontier|introduce/i);
    expect(CONNECT_TITLE).toBe("Connect these verses");
    expect(CONNECT_COPY).toBe("Say them together so they stay linked.");
    expect(CONNECT_RECITE_LABEL).toBe("Join verses");
    expect(WARMUP_PROMPT_COPY).toMatch(/Warm up/i);
    expect(WARMUP_PROMPT_COPY).not.toMatch(/rope/i);
    expect(WARMUP_SKIP_LABEL).toBe("Skip warm-up");
    expect(PRACTICE_WHAT_YOU_KNOW_LABEL).toBe("Go over what you know");
    expect(SECTION_COMPLETE_COPY).toMatch(/finished this section/);
    expect(SECTION_RECITE_LABEL).toBe("Recite this section");
  });
});
