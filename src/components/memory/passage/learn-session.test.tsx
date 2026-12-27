import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionNow, resetSessionNowForTests } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import {
  resetServerClockForTests,
  setServerClockGap,
} from "@/lib/server-clock";
import {
  fetchChapters,
  introduceNext,
  mockPassageSession,
  PACK_ID,
  PASSAGE_ONE,
  PASSAGE_TWO,
  passageView,
  piece,
  psalm23,
  recordAttempt,
  renderSession,
} from "@/test/passage-session-kit";

import {
  BUDGET_EXHAUSTED_COPY,
  DONE_FOR_NOW_LABEL,
  FRONTIER_LOCKED_COPY,
  NEXT_VERSE_PROMPT_COPY,
  STOP_BEFORE_LABEL,
  WARMUP_PROMPT_COPY,
} from "./passage-session-model";
import type { PassageView } from "./passage-session-types";
import { CARRIED_OVER_SEEN_KEY_PREFIX } from "./use-carried-over-notice";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/pack_1/learn", state: {} }),
}));

describe("LearnSession", () => {
  beforeEach(mockPassageSession);

  function warmupView(attachment: "attached" | "solid"): PassageView {
    const now = getSessionNow();
    fetchChapters.mockResolvedValue([
      {
        chapter: 23,
        data: {
          ...psalm23,
          verses: [
            ...psalm23.verses,
            {
              number: 3,
              text: "He restores my soul. He leads me in paths of righteousness.",
            },
          ],
        },
      },
    ]);
    const learned = { learnStage: attachment === "solid" ? 3 : 2 };
    return passageView(
      [
        piece(0, attachment, { ...learned, dueAt: now + DAY_MS }),
        piece(1, attachment, { ...learned, dueAt: now + DAY_MS }),
        piece(2, "learning", { learnStage: 1, dueAt: now }),
      ],
      { lastSessionAt: now - 60_000 },
    );
  }

  it("shows where a from-memory warm-up stops", async () => {
    renderSession(warmupView("solid"));

    expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
    const cue = await screen.findByLabelText(STOP_BEFORE_LABEL);
    expect(cue).toHaveTextContent("He restores my soul…");
  });

  it("leaves the stop-before cue off a warm-up that still shows hints", async () => {
    renderSession(warmupView("attached"));

    expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
    expect(await screen.findByLabelText("Hint")).toBeInTheDocument();
    expect(screen.queryByLabelText(STOP_BEFORE_LABEL)).not.toBeInTheDocument();
  });

  it("jumps into a due verse instead of a mixed recitation", async () => {
    renderSession(
      passageView([
        piece(0, "attached", { learnStage: 2 }),
        piece(1, "learning", { learnStage: 0 }),
      ]),
    );

    expect(
      screen.getByRole("status", {
        name: "Session phase: Fill in the blanks",
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Type what you remember"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Your verse")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Your recited passage"),
    ).not.toBeInTheDocument();
  });

  it("auto-starts the first verse instead of an introduce screen", async () => {
    renderSession(passageView([piece(0, "unreached"), piece(1, "unreached")]));

    expect(
      screen.getByLabelText("Starting the first verse"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/introduced a new piece/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /introduce/i }),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(introduceNext).toHaveBeenCalled();
    });
    const [args] = introduceNext.mock.calls[0] as [
      { packId: string; now: number; tzOffsetMinutes: number },
    ];
    expect(args.packId).toBe(PACK_ID);
    expect(args.now).toEqual(expect.any(Number));
    expect(args.tzOffsetMinutes).toEqual(expect.any(Number));
    expect(recordAttempt).not.toHaveBeenCalled();

    expect(
      await screen.findByText("Read it through, then continue"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Session phase: Read" }),
    ).toBeInTheDocument();
  });

  it("sends the checked session clock on introduce, not raw device time", async () => {
    resetSessionNowForTests();
    resetServerClockForTests();
    setServerClockGap(-DAY_MS);
    renderSession(passageView([piece(0, "unreached"), piece(1, "unreached")]));

    await waitFor(() => {
      expect(introduceNext).toHaveBeenCalled();
    });
    const [args] = introduceNext.mock.calls[0] as [
      { packId: string; now: number; tzOffsetMinutes: number },
    ];
    expect(args.now).toBe(getSessionNow());
    expect(Math.abs(args.now - Date.now())).toBeGreaterThan(DAY_MS / 2);
    resetServerClockForTests();
    resetSessionNowForTests();
  });

  it("lets the learner retry when auto-start fails", async () => {
    const onExit = vi.fn();
    introduceNext.mockRejectedValue(new Error("ConvexError"));
    renderSession(
      passageView([piece(0, "unreached"), piece(1, "unreached")]),
      onExit,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /couldn't start the next verse/i,
    );
    expect(
      screen.queryByText("Read it through, then continue"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start Psalm 23:1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    ).toBeInTheDocument();
    expect(recordAttempt).not.toHaveBeenCalled();

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(introduceNext).toHaveBeenCalledTimes(1);
  });

  it("prompts the next verse without a recitation box after today's work", async () => {
    const onExit = vi.fn();
    renderSession(
      passageView([
        piece(0, "attached", {
          learnStage: 2,
          dueAt: getSessionNow() + DAY_MS,
        }),
        piece(1, "unreached"),
      ]),
      onExit,
    );

    expect(screen.getByText("Psalm 23:1")).toBeInTheDocument();
    expect(screen.getByText(NEXT_VERSE_PROMPT_COPY)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Start Psalm 23:2" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Your recited passage"),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(introduceNext).not.toHaveBeenCalled();
  });

  it("does not render a blank Learn screen when the current verse is locked", async () => {
    const onExit = vi.fn();
    renderSession(
      passageView([
        piece(0, "attached", {
          learnStage: 2,
          dueAt: getSessionNow() + DAY_MS,
        }),
      ]),
      onExit,
    );

    expect(screen.getByText(FRONTIER_LOCKED_COPY)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Your verse")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Your recited passage"),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("ends the session when today's introduce budget is used", async () => {
    const onExit = vi.fn();
    renderSession(
      passageView(
        [piece(0, "solid", { learnStage: 3 }), piece(1, "unreached")],
        { remainingIntroduces: 0, addsOnDay: 5 },
      ),
      onExit,
    );

    expect(screen.getByText(BUDGET_EXHAUSTED_COPY)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Start / }),
    ).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(introduceNext).not.toHaveBeenCalled();
  });

  it("shows the end of the previous verse at From Memory", async () => {
    renderSession(
      passageView([
        piece(0, "solid", { learnStage: 3 }),
        piece(1, "learning", { learnStage: 3, stageReps: 0 }),
      ]),
    );

    expect(
      await screen.findByText("Type the verse from memory"),
    ).toBeInTheDocument();
    const cue = await screen.findByLabelText("Pick up after");
    expect(cue).toHaveTextContent("my shepherd; I shall not want.");
    expect(cue).not.toHaveTextContent(PASSAGE_TWO);
  });

  it("shows the start of the next verse at From Memory, even on verse 1", async () => {
    renderSession(
      passageView([
        piece(0, "learning", { learnStage: 3, stageReps: 0 }),
        piece(1, "unreached"),
      ]),
    );

    const cue = await screen.findByLabelText(STOP_BEFORE_LABEL);
    expect(cue).toHaveTextContent("He makes me lie…");
    expect(screen.queryByLabelText("Pick up after")).not.toBeInTheDocument();
  });

  it("does not add a stop-before cue on the last verse", async () => {
    renderSession(
      passageView([
        piece(0, "solid", { learnStage: 3 }),
        piece(1, "learning", { learnStage: 3, stageReps: 0 }),
      ]),
    );

    expect(await screen.findByLabelText("Pick up after")).toBeInTheDocument();
    expect(screen.queryByLabelText(STOP_BEFORE_LABEL)).not.toBeInTheDocument();
  });

  it("does not add a pick-up cue while hints are still shown", async () => {
    renderSession(
      passageView([
        piece(0, "solid", { learnStage: 3 }),
        piece(1, "learning", { learnStage: 2, stageReps: 0 }),
      ]),
    );

    expect(
      await screen.findByText("Type what you remember"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Pick up after")).not.toBeInTheDocument();
  });

  it("does not add a stop-before cue while hints are still shown", async () => {
    renderSession(
      passageView([
        piece(0, "learning", { learnStage: 2, stageReps: 0 }),
        piece(1, "unreached"),
      ]),
    );

    expect(
      await screen.findByText("Type what you remember"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(STOP_BEFORE_LABEL)).not.toBeInTheDocument();
  });

  it("sends the verse word count with a frontier attempt", async () => {
    renderSession(
      passageView([piece(0, "learning", { learnStage: 0, stageReps: 0 })]),
    );

    expect(
      await screen.findByText("Read it through, then continue"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => {
      expect(recordAttempt).toHaveBeenCalled();
    });
    const [args] = recordAttempt.mock.calls[0] as [
      { kind: string; wordCount?: number },
    ];
    expect(args.kind).toBe("frontier");
    expect(args.wordCount).toBeGreaterThan(0);
  });

  it("opens the next verse when the app has been open for 45 minutes", async () => {
    const openedAt = getSessionNow();
    vi.useFakeTimers({ toFake: ["Date"], now: openedAt + 45 * 60_000 });
    try {
      const learned = piece(0, "attached", {
        learnStage: 2,
        dueAt: openedAt + DAY_MS,
      });
      introduceNext.mockImplementation(() =>
        Promise.resolve(
          passageView([learned, piece(1, "learning", { dueAt: Date.now() })], {
            addsOnDay: 1,
          }),
        ),
      );
      renderSession(passageView([learned, piece(1, "unreached")]));

      await userEvent.click(
        await screen.findByRole("button", { name: "Start Psalm 23:2" }),
      );

      expect(
        await screen.findByText("Read it through, then continue"),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      resetSessionNowForTests();
    }
  });

  it("advances the journey bar on a qualifying check before Continue", async () => {
    const started = piece(0, "learning", { learnStage: 1, stageReps: 0 });
    const progressed = piece(0, "learning", { learnStage: 1, stageReps: 1 });
    recordAttempt.mockResolvedValue(passageView([progressed]));

    renderSession(passageView([started]));

    const journeyBefore = await screen.findByLabelText(/Learning journey:/);
    const pctBefore = Number(
      (journeyBefore.getAttribute("aria-label") ?? "").match(/(\d+)%/)?.[1],
    );
    expect(
      screen.getByText(/First letters · 1 of \d+ today/),
    ).toBeInTheDocument();

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    expect(await screen.findByText("Perfect!")).toBeVisible();
    expect(screen.getByText("100% correct")).toBeVisible();
    await waitFor(() => {
      const journeyAfter = screen.getByLabelText(/Learning journey:/);
      const pctAfter = Number(
        (journeyAfter.getAttribute("aria-label") ?? "").match(/(\d+)%/)?.[1],
      );
      expect(pctAfter).toBeGreaterThan(pctBefore);
    });
    // Step label stays on the graded step; only the journey bar moves early.
    expect(
      screen.getByText(/First letters · 1 of \d+ today/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Continue|Try again/ }),
    ).toBeInTheDocument();
  });

  it("hands the journey bar to reviewing progress on the final qualifying check", async () => {
    const almostDone = piece(0, "learning", {
      learnStage: 3,
      stageReps: 1,
    });
    const graduated = piece(0, "solid", {
      learnStage: 3,
      stageReps: 0,
    });
    recordAttempt.mockResolvedValue(
      passageView([graduated], { status: "reviewing" }),
    );

    renderSession(passageView([almostDone]));

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    expect(await screen.findByText("Perfect!")).toBeVisible();
    await waitFor(() => {
      expect(
        screen.getByLabelText(/Progress to mastered: Memorized/),
      ).toBeInTheDocument();
    });
  });

  it("keeps the typed answer when a try doesn't save", async () => {
    recordAttempt.mockRejectedValue(new Error("offline"));
    renderSession(passageView([piece(0, "learning", { learnStage: 1 })]));

    const answer = await screen.findByLabelText("Your verse");
    await userEvent.click(answer);
    await userEvent.paste(PASSAGE_ONE);
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save that attempt. Please try again.",
    );
    expect(screen.getByLabelText("Your verse")).toBe(answer);
    expect(answer).toHaveValue(PASSAGE_ONE);
    expect(screen.queryByText(/% correct/)).not.toBeInTheDocument();

    // The next try that saves clears the error.
    recordAttempt.mockResolvedValue(
      passageView([piece(0, "learning", { learnStage: 1, stageReps: 1 })]),
    );
    await userEvent.click(screen.getByRole("button", { name: /Check answer/ }));
    expect(await screen.findByText("100% correct")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  describe("carried-over notice", () => {
    const carriedView = () =>
      passageView([
        piece(0, "solid", { learnStage: 3, carriedOver: true }),
        piece(1, "unreached"),
      ]);
    const seenKey = `${CARRIED_OVER_SEEN_KEY_PREFIX}passage_1`;

    beforeEach(() => {
      localStorage.clear();
    });

    it("says once that a memorized verse is skipped, until dismissed", async () => {
      renderSession(carriedView());

      const note = screen.getByRole("note");
      expect(note).toHaveTextContent(
        "Verse 1 is already memorized, so we'll skip ahead.",
      );
      await waitFor(() => expect(localStorage.getItem(seenKey)).toBe("1"));

      await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("stays quiet once this passage has shown it", () => {
      localStorage.setItem(seenKey, "1");
      renderSession(carriedView());

      expect(screen.queryByRole("note")).not.toBeInTheDocument();
    });

    it("stays quiet without carried-over verses or once reviewing", () => {
      const { unmount } = renderSession(
        passageView([
          piece(0, "solid", { learnStage: 3 }),
          piece(1, "unreached"),
        ]),
      );
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
      unmount();

      renderSession(
        passageView([piece(0, "solid", { learnStage: 3, carriedOver: true })], {
          status: "reviewing",
        }),
      );
      expect(screen.queryByRole("note")).not.toBeInTheDocument();
      expect(localStorage.getItem(seenKey)).toBeNull();
    });
  });
});
