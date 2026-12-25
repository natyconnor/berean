import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { formatDueDay } from "@/lib/memorize-plan";
import { DAY_MS } from "@/lib/memory-scheduler";
import { LOADING } from "@/test/convex-mock";
import {
  answerBox,
  applyHeldAttempt,
  checkAnswer as check,
  clickButton,
  expectFreshStep,
  fetchChapters,
  FULL,
  hintText,
  holdAttempt,
  memorized,
  mockMemorizedSaves,
  mockPassageSession,
  notePracticeRecital,
  ONE_BLANK,
  ONE_EVERY,
  ONE_HALF,
  onePiece,
  PACK_ID,
  PASSAGE_ONE,
  PASSAGE_TWO,
  passageView,
  piece,
  psalm23,
  recentReviews,
  recordAttempt,
  renderReview,
  renderSession,
  reviewView,
  savedDue,
  scores,
  TWO_BLANK,
  TWO_EVERY,
  TWO_HALF,
  verse,
  WEAK_TWO,
  type ChapterResults,
  type HeldId,
} from "@/test/passage-session-kit";
import { mockStepLabelLayout } from "@/test/step-label-layout";

import { PassageSession } from "./passage-session";
import type { PassageView } from "./passage-session-types";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/pack_1/review", state: {} }),
}));

// Refresh's first First letters step letters the first half of each hinted
// verse, so its hint is predictable here (the random pick is unit-tested).
vi.mock("@/lib/verse-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verse-hint")>()),
  seededRandom: () => () => 0,
}));

describe("ReviewSession", () => {
  beforeEach(mockPassageSession);

  describe("standalone review", () => {
    const solidPieces = () => [
      piece(0, "solid", { learnStage: 3 }),
      piece(1, "solid", { learnStage: 3 }),
    ];
    const savedDueAt = () => getSessionNow() + 3 * DAY_MS;

    beforeEach(() => {
      const saved = passageView(solidPieces(), {
        status: "reviewing",
        dueAt: savedDueAt(),
      });
      recordAttempt.mockResolvedValue(saved);
      holdAttempt.mockResolvedValue({ heldId: "held_1" as HeldId });
      applyHeldAttempt.mockResolvedValue(saved);
    });

    function renderReview(onExit: () => void = () => {}) {
      return renderSession(
        passageView(solidPieces(), { status: "reviewing" }),
        onExit,
        { endsAfterReview: true },
      );
    }

    /** The one counted try: saved directly, or held and then applied. */
    function savedAccuracy(): number {
      const calls = [
        ...recordAttempt.mock.calls,
        ...holdAttempt.mock.calls,
      ] as [{ accuracy: number }][];
      expect(calls).toHaveLength(1);
      return calls[0]?.[0].accuracy ?? -1;
    }

    function countedSaves(): number {
      return (
        recordAttempt.mock.calls.length + applyHeldAttempt.mock.calls.length
      );
    }

    it.each([
      ["an exact answer", `${PASSAGE_ONE} ${PASSAGE_TWO}`, [100, 100]],
      ["mistakes", `${PASSAGE_ONE} He makes me sit in pastures.`, [1, 99]],
      ["a 0% answer", "nothing here matches", [0, 0]],
    ] as const)(
      "finishes once with a summary after %s",
      async (_label, answer, [min, max]) => {
        const onExit = vi.fn();
        renderReview(onExit);

        await check(answer);
        await userEvent.click(
          await screen.findByRole("button", { name: /Continue/ }),
        );

        const heading = await screen.findByRole("heading", {
          name: "Review complete",
        });
        expect(heading).toHaveFocus();
        expect(
          screen.getAllByRole("heading", { name: "Review complete" }),
        ).toHaveLength(1);
        const accuracy = savedAccuracy();
        expect(accuracy).toBeGreaterThanOrEqual(min);
        expect(accuracy).toBeLessThanOrEqual(max);
        expect(screen.getByText(`${accuracy}%`)).toBeInTheDocument();
        expect(screen.getByText("Accuracy")).toBeInTheDocument();
        expect(
          screen.getByText("Psalm 23", { selector: "li p" }),
        ).toBeVisible();
        expect(
          screen.getByText(
            `Next review ${formatDueDay(savedDueAt(), getSessionNow())}`,
          ),
        ).toBeInTheDocument();
        // Never back into From memory.
        expect(screen.queryByLabelText("Your recited passage")).toBeNull();
        expect(
          screen.queryByText("Recite the whole passage from memory"),
        ).toBeNull();

        await userEvent.click(screen.getByRole("button", { name: "Done" }));
        expect(onExit).toHaveBeenCalledTimes(1);
        expect(countedSaves()).toBe(1);
      },
    );

    it("drops the step label from the header on the summary", async () => {
      renderReview();
      const header = screen.getByRole("banner");
      expect(
        within(header).getByRole("status", {
          name: "Session phase: Recite it all",
        }),
      ).toBeInTheDocument();

      await check(`${PASSAGE_ONE} ${PASSAGE_TWO}`);
      await userEvent.click(
        await screen.findByRole("button", { name: /Continue/ }),
      );

      await screen.findByRole("heading", { name: "Review complete" });
      expect(
        within(header).queryByRole("status", { name: /Session phase/ }),
      ).toBeNull();
      expect(within(header).queryByText("Recite it all")).toBeNull();
      expect(
        within(header).getByRole("heading", { level: 1, name: "Psalm 23" }),
      ).toBeInTheDocument();
    });

    it("keeps the error and shows no summary when the save fails", async () => {
      recordAttempt.mockRejectedValue(new Error("offline"));
      renderReview();

      await check(`${PASSAGE_ONE} ${PASSAGE_TWO}`);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save that attempt. Please try again.",
      );
      expect(screen.getByLabelText("Your recited passage")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Continue/ })).toBeNull();
      expect(
        screen.queryByRole("heading", { name: "Review complete" }),
      ).toBeNull();
    });
  });

  describe("Memorized review refresher", () => {
    const PASSAGE_TOOLTIP =
      "Do a refresher on this passage for some more practice.";

    beforeEach(mockMemorizedSaves);

    it("offers a quiet link only once a due passage's text is loaded", async () => {
      let resolve: (value: ChapterResults) => void = () => {};
      fetchChapters.mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      );
      renderReview();
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
      resolve([{ chapter: 23, data: psalm23 }]);
      expect(
        await screen.findByRole("button", { name: "Need a refresher?" }),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Recite the whole passage from memory"),
      ).toBeInTheDocument();
      expect(screen.getByText("2 verses · whole passage")).toBeInTheDocument();
    });

    it("shows no link on a text error or while learning", async () => {
      fetchChapters.mockRejectedValue(new Error("offline"));
      const { unmount } = renderReview();
      expect(
        await screen.findByText("Couldn't load verse text."),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
      unmount();

      fetchChapters.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
      // Recite it all while learning shows the same empty panel, without a
      // link: only the warm-up and the section recital refresh (S15).
      renderSession(passageView(memorized()));
      await screen.findByText(/No hint text/);
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
    });

    it("runs a pre-try refresher: First letters counts nothing, From memory counts and keeps it", async () => {
      renderReview(reviewView({ shakyVerses: [verse(2)] }));
      await clickButton("Need a refresher?");
      await expectFreshStep("Refresh · First letters · 1 of 2");
      // Only the shaky verse 2 is hinted, on half its words; verse 1 before
      // it stays blank.
      expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);

      // Step 1 under 85% only continues, and the count grows to 3 (F9).
      await check("The Lord");
      expect(await screen.findByText(/% correct/)).toBeInTheDocument();
      expect(
        screen.getByText("Refresh · First letters · 1 of 3"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      // Both verses missed, so both get every word, verse 1 included.
      expect(hintText()).toBe(`${ONE_EVERY} ${TWO_EVERY}`);

      // The every-word step retries on the same hint (F10).
      await check("The Lord");
      await clickButton(/Try again/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      expect(hintText()).toBe(`${ONE_EVERY} ${TWO_EVERY}`);

      await check(FULL);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 3 of 3");
      expect(
        screen.getByText("Now try it without the hints."),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Hint")).toBeNull();
      expect(answerBox()).toHaveAttribute(
        "placeholder",
        "Type the passage from memory",
      );
      expect(
        screen.getByText("Recite the whole passage from memory"),
      ).toBeInTheDocument();
      expect(recordAttempt).not.toHaveBeenCalled();

      await check(FULL);
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      expect(recordAttempt).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "review",
          accuracy: 100,
          refresherUsed: true,
          replaceHeldId: undefined,
          verseScores: scores(100, 100),
        }),
      );
      expect(
        await screen.findByText(
          `Next review ${formatDueDay(savedDue(), getSessionNow())}.`,
        ),
      ).toBeInTheDocument();
      await clickButton(/Continue/);
      expect(
        await screen.findByRole("heading", { name: "Review complete" }),
      ).toBeInTheDocument();
      // No first try to show: the From memory score and the note, as a verse.
      expect(screen.getByText("100% · Refresher used")).toBeInTheDocument();
    });

    it("hints every verse when none is shaky or when all are (AC9)", async () => {
      const { unmount } = renderReview();
      await clickButton("Need a refresher?");
      await screen.findByText("Refresh · First letters · 1 of 2");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      unmount();

      renderReview(reviewView({ shakyVerses: [verse(1), verse(2)] }));
      await clickButton("Need a refresher?");
      await screen.findByText("Refresh · First letters · 1 of 2");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
    });

    it("skips the every-word step when every verse reaches 85% (F3)", async () => {
      renderReview(reviewView({ shakyVerses: [verse(2)] }));
      await clickButton("Need a refresher?");
      await check(FULL);
      expect(
        screen.getByText("Refresh · First letters · 1 of 2"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 2 of 2");
      expect(screen.queryByLabelText("Hint")).toBeNull();
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("gives every word only to the verses step 1 missed (F4, S11)", async () => {
      // Nothing shaky and no held miss: step 1 half-hints every verse (AC9).
      renderReview();
      await clickButton("Need a refresher?");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      await check(PASSAGE_ONE);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      // Verse 1 passed and stays blank in place; the range is unchanged.
      expect(hintText()).toBe(`${ONE_BLANK} ${TWO_EVERY}`);
      await check(FULL);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 3 of 3");
      expect(recordAttempt).not.toHaveBeenCalled();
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
          await clickButton("Need a refresher?");
          await check("The Lord");
          // On a slow machine step 1 is still easing in here, and its late
          // reveal would be mistaken for step 2's.
          await waitFor(() => expect(layout.labelMeasures).not.toEqual([]));
          layout.scrollToTop();
          await clickButton(/Continue/);
          await expectFreshStep("Refresh · First letters · 2 of 3");
          // Measured only once the new card has eased in.
          await waitFor(() => expect(layout.labelMeasures).not.toEqual([]));
          expect(layout.labelMeasures.every((m) => m.settled)).toBe(true);
          expect(layout.labelTop()).toBe(settledTop);
          const scrolls = layout.labelScrolls.length;
          expect(scrolls).toBe(labelTop === settledTop ? 0 : 1);

          await check("The Lord");
          await clickButton(/Try again/);
          await expectFreshStep("Refresh · First letters · 2 of 3");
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
          await screen.findByRole("button", { name: "Need a refresher?" });
          layout.scrollToTop();
          await clickButton("Need a refresher?");
          await expectFreshStep("Refresh · First letters · 1 of 2");
          await waitFor(() => expect(layout.labelMeasures).not.toEqual([]));
          expect(layout.labelMeasures.every((m) => m.settled)).toBe(true);
          expect(layout.labelTop()).toBe(settledTop);
          expect(layout.labelScrolls).toHaveLength(
            labelTop === settledTop ? 0 : 1,
          );
        } finally {
          layout.restore();
        }
      },
    );

    it("holds a cold miss on the server and counts it on Continue", async () => {
      renderReview();
      await check(WEAK_TWO);
      const offer = await screen.findByRole("button", {
        name: "Need a refresher?",
      });
      await waitFor(() => expect(offer).toHaveFocus());
      expect(screen.getByText(PASSAGE_TOOLTIP)).toBeInTheDocument();
      expect(screen.getByText(/65% correct/)).toBeInTheDocument();
      expect(screen.getByText(/^Next review /)).toBeInTheDocument();
      expect(holdAttempt).toHaveBeenCalledTimes(1);
      expect(holdAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ accuracy: 65, verseScores: scores(100, 25) }),
      );
      expect(recordAttempt).not.toHaveBeenCalled();
      expect(applyHeldAttempt).not.toHaveBeenCalled();

      await clickButton(/Continue/);
      expect(applyHeldAttempt).toHaveBeenCalledTimes(1);
      expect(applyHeldAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ heldId: "held_1", packId: PACK_ID }),
      );
      expect(
        await screen.findByRole("heading", { name: "Review complete" }),
      ).toBeInTheDocument();
      expect(screen.getByText("65%")).toBeInTheDocument();
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("shows no offer until the miss is held, and retries the same hold", async () => {
      holdAttempt.mockRejectedValueOnce(new Error("offline"));
      renderReview();
      await check(WEAK_TWO);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save your result. Please try again.",
      );
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
      expect(screen.queryByText(/^Next review /)).toBeNull();

      await clickButton(/Try again/);
      const offer = await screen.findByRole("button", {
        name: "Need a refresher?",
      });
      await waitFor(() => expect(offer).toHaveFocus());
      const [first, second] = holdAttempt.mock.calls as unknown[][];
      expect(second?.[0]).toEqual(first?.[0]);
    });

    it("saves an 85%+ cold try right away with no offer", async () => {
      renderReview();
      // 16 of 17 words: 94%.
      await check(`${PASSAGE_ONE} He makes me lie down in green`);
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      await screen.findByRole("button", { name: /Continue/ });
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
    });

    it("summarizes the cold try, then From memory, and averages only those", async () => {
      renderReview();
      // Seven exact words, two small typos, three more exact, five missing:
      // (10 + 2 × 0.8) / 17 = 68%.
      await check("The Lorf is my shepherf; I shall not want. He makes me");
      expect(await screen.findByText(/68% correct/)).toBeInTheDocument();
      await clickButton("Need a refresher?");
      // First letters misses and a pass never reach the summary.
      await check("The Lord");
      await clickButton(/Continue/);
      await check("The Lord");
      await clickButton(/Try again/);
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 3 of 3");
      await check(FULL);
      await clickButton(/Continue/);

      await screen.findByRole("heading", { name: "Review complete" });
      expect(screen.getByText("84%")).toBeInTheDocument();
      expect(
        screen.getByText("68% → 100% · Refresher used"),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          `Next review ${formatDueDay(savedDue(), getSessionNow())}`,
        ),
      ).toBeInTheDocument();
    });

    it("still shows one score when no refresher was used", async () => {
      renderReview();
      await check(`${PASSAGE_ONE} He makes me lie down in green`);
      await clickButton(/Continue/);
      await screen.findByRole("heading", { name: "Review complete" });
      expect(screen.getByText("94%")).toBeInTheDocument();
      expect(screen.queryByText(/Refresher used/)).toBeNull();
      expect(screen.queryByText(/→/)).toBeNull();
    });

    it("hints the held miss's weak verses at once, then replaces the miss", async () => {
      renderReview();
      await check(WEAK_TWO);
      await clickButton("Need a refresher?");
      await expectFreshStep("Refresh · First letters · 1 of 2");
      expect(hintText()).toMatch(/^[_\s;.]+ H_ m____/);
      expect(recordAttempt).not.toHaveBeenCalled();

      await check(FULL);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 2 of 2");
      await check(FULL);

      expect(recordAttempt).toHaveBeenCalledTimes(1);
      expect(recordAttempt).toHaveBeenCalledWith(
        expect.objectContaining({
          accuracy: 100,
          refresherUsed: true,
          replaceHeldId: "held_1",
          verseScores: scores(100, 100),
        }),
      );
      await screen.findByText(/^Next review /);
      await clickButton(/Continue/);
      await screen.findByRole("heading", { name: "Review complete" });
      // Both unhinted tries count: (65 + 100) / 2, rounded.
      expect(screen.getByText("83%")).toBeInTheDocument();
      expect(
        screen.getByText("65% → 100% · Refresher used"),
      ).toBeInTheDocument();
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      expect(applyHeldAttempt).not.toHaveBeenCalled();
    });

    it("counts a seen miss by its held id when leaving the result or its refresher", async () => {
      const first = renderReview();
      await check(WEAK_TWO);
      await screen.findByRole("button", { name: "Need a refresher?" });
      first.unmount();
      expect(applyHeldAttempt).toHaveBeenCalledTimes(1);
      expect(applyHeldAttempt).toHaveBeenLastCalledWith(
        expect.objectContaining({ heldId: "held_1" }),
      );

      holdAttempt.mockResolvedValue({ heldId: "held_2" as HeldId });
      const second = renderReview();
      await check(WEAK_TWO);
      await clickButton("Need a refresher?");
      await screen.findByText("Refresh · First letters · 1 of 2");
      window.dispatchEvent(new Event("pagehide"));
      expect(applyHeldAttempt).toHaveBeenCalledTimes(2);
      expect(applyHeldAttempt).toHaveBeenLastCalledWith(
        expect.objectContaining({ heldId: "held_2" }),
      );
      // Already applied on pagehide: unmounting does not apply it again.
      second.unmount();
      expect(applyHeldAttempt).toHaveBeenCalledTimes(2);
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("leaves a held miss to the server when the tab dies, and a reload opens fresh", async () => {
      const first = renderReview();
      await check(WEAK_TWO);
      await screen.findByRole("button", { name: "Need a refresher?" });
      // The leave-time apply never lands; the held row stays for the next
      // load or the backstop, which apply it once (held-passage-attempts.test).
      applyHeldAttempt.mockRejectedValueOnce(new Error("tab closed"));
      first.unmount();
      expect(applyHeldAttempt).toHaveBeenCalledTimes(1);

      // After the reload the passage is no longer due: a miss is practice.
      renderReview(reviewView({ dueAt: savedDue() }));
      await check(WEAK_TWO);
      await screen.findByText(
        "This was just practice, so your progress didn't change.",
      );
      expect(holdAttempt).toHaveBeenCalledTimes(1);
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("counts nothing when leaving a pre-try refresher", async () => {
      const { unmount } = renderReview();
      await clickButton("Need a refresher?");
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 2 of 2");
      unmount();
      expect(recordAttempt).not.toHaveBeenCalled();
      expect(holdAttempt).not.toHaveBeenCalled();
      expect(applyHeldAttempt).not.toHaveBeenCalled();
      expect(notePracticeRecital).not.toHaveBeenCalled();
    });

    it("retries the same From memory result after a failed save", async () => {
      let finish: (value: PassageView) => void = () => {};
      const pendingSave = new Promise<PassageView>((done) => {
        finish = done;
      });
      recordAttempt
        .mockRejectedValueOnce(new Error("offline"))
        .mockReturnValueOnce(pendingSave);
      renderReview();
      await clickButton("Need a refresher?");
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 2 of 2");
      await check(FULL);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save your result. Please try again.",
      );
      expect(screen.queryByText(/^Next review /)).toBeNull();
      const retry = screen.getByRole("button", { name: /Try again/ });
      await waitFor(() => expect(retry).toHaveFocus());
      await userEvent.dblClick(retry);
      expect(
        await screen.findByRole("button", { name: "Saving…" }),
      ).toBeDisabled();
      expect(recordAttempt).toHaveBeenCalledTimes(2);
      const [first, second] = recordAttempt.mock.calls as unknown[][];
      expect(second?.[0]).toEqual(first?.[0]);

      finish(
        passageView(memorized(), { status: "reviewing", dueAt: savedDue() }),
      );
      expect(await screen.findByText(/^Next review /)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      await clickButton(/Continue/);
      await screen.findByRole("heading", { name: "Review complete" });
      expect(recordAttempt).toHaveBeenCalledTimes(2);
    });

    it("keeps a held miss when applying it fails, then applies the same one", async () => {
      applyHeldAttempt.mockRejectedValueOnce(new Error("offline"));
      renderReview();
      await check(WEAK_TWO);
      await clickButton(/Continue/);
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save your result. Please try again.",
      );
      await clickButton(/Try again/);
      await screen.findByRole("heading", { name: "Review complete" });
      expect(applyHeldAttempt).toHaveBeenCalledTimes(2);
      const [first, second] = applyHeldAttempt.mock.calls as [
        { heldId: string },
      ][];
      expect(second?.[0].heldId).toBe(first?.[0].heldId);
      expect(holdAttempt).toHaveBeenCalledTimes(1);
      expect(recordAttempt).not.toHaveBeenCalled();
    });

    it("lets a counted refresher miss stand; another refresher is practice only", async () => {
      renderReview();
      await clickButton("Need a refresher?");
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 2 of 2");
      await check(WEAK_TWO);
      expect(recordAttempt).toHaveBeenCalledTimes(1);

      await clickButton("Try another refresher");
      await expectFreshStep("Refresh · First letters · 1 of 2");
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 2 of 2");
      await check(FULL);

      expect(
        await screen.findByText(
          "This was just practice, so your progress didn't change.",
        ),
      ).toBeInTheDocument();
      expect(notePracticeRecital).toBeCalledWith(
        expect.objectContaining({ verseScores: scores(100, 100) }),
      );
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      // A 100% practice pass leaves only Continue.
      expect(
        screen.queryByRole("button", { name: "Try another refresher" }),
      ).toBeNull();
      await clickButton(/Continue/);
      await screen.findByRole("heading", { name: "Review complete" });
      expect(screen.getByText("65%")).toBeInTheDocument();
    });

    describe("inside one multi-verse piece", () => {
      // Verse 1 is 9 words, verse 2 is 8: either alone misses overall.
      it("marks and hints only an omitted first verse, not its piece-mate", async () => {
        renderReview(reviewView({ pieces: onePiece() }));
        await check(PASSAGE_TWO);
        expect(holdAttempt).toHaveBeenCalledWith(
          expect.objectContaining({ verseScores: scores(0, 100) }),
        );
        await clickButton("Need a refresher?");
        await screen.findByText("Refresh · First letters · 1 of 2");
        expect(hintText()).toBe(`${ONE_HALF} ${TWO_BLANK}`);
      });

      it("marks and hints only an omitted second verse, not its piece-mate", async () => {
        renderReview(reviewView({ pieces: onePiece() }));
        await check(PASSAGE_ONE);
        expect(holdAttempt).toHaveBeenCalledWith(
          expect.objectContaining({ verseScores: scores(100, 0) }),
        );
        await clickButton("Need a refresher?");
        await screen.findByText("Refresh · First letters · 1 of 2");
        expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);
      });

      it("hints a remembered shaky verse alone within its piece", async () => {
        renderReview(
          reviewView({ pieces: onePiece(), shakyVerses: [verse(2)] }),
        );
        await clickButton("Need a refresher?");
        await screen.findByText("Refresh · First letters · 1 of 2");
        expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);
      });

      it("sends practice scores per verse, so only the clean verse can clear", async () => {
        renderReview(
          reviewView({
            pieces: onePiece(),
            shakyVerses: [verse(1), verse(2)],
          }),
        );
        await clickButton("Need a refresher?");
        await check(FULL);
        await clickButton(/Continue/);
        await screen.findByText("Refresh · From memory · 2 of 2");
        await check(WEAK_TWO);
        await clickButton("Try another refresher");
        await check(FULL);
        await clickButton(/Continue/);
        await screen.findByText("Refresh · From memory · 2 of 2");
        await check(WEAK_TWO);
        expect(notePracticeRecital).toHaveBeenCalledWith(
          expect.objectContaining({ verseScores: scores(100, 25) }),
        );
      });
    });

    describe("S12: Practice anytime on a not-due passage (R40)", () => {
      const notDueView = (extra?: Partial<PassageView>) =>
        reviewView({ dueAt: savedDue(), ...extra });

      function renderPractice(view: PassageView, onExit = vi.fn()) {
        renderSession(view, onExit);
        return onExit;
      }

      /** Practice saves nothing and never reaches a session summary. */
      function expectNothingCounted() {
        expect(recordAttempt).not.toHaveBeenCalled();
        expect(holdAttempt).not.toHaveBeenCalled();
        expect(applyHeldAttempt).not.toHaveBeenCalled();
        expect(screen.queryByText(/^Next review /)).toBeNull();
        expect(
          screen.queryByRole("heading", { name: "Review complete" }),
        ).toBeNull();
        expect(screen.queryByText("Accuracy")).toBeNull();
      }

      /** Continue goes back to the page it came from, without a new prompt. */
      async function continueBack(onExit: ReturnType<typeof vi.fn>) {
        await clickButton(/Continue/);
        expect(onExit).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/No hint text/)).toBeNull();
        expect(
          screen.getByText(
            "This was just practice, so your progress didn't change.",
          ),
        ).toBeInTheDocument();
        expectNothingCounted();
      }

      it.each([
        ["Memorized", "a pass", "reviewing", FULL, /100% correct/, [100, 100]],
        [
          "Memorized",
          "a miss",
          "reviewing",
          WEAK_TWO,
          /65% correct/,
          [100, 25],
        ],
        ["Mastered", "a pass", "mastered", FULL, /100% correct/, [100, 100]],
        ["Mastered", "a miss", "mastered", WEAK_TWO, /65% correct/, [100, 25]],
      ] as const)(
        "R40: a not-due %s passage's plain Practice is practice only on %s, then Continue returns",
        async (_label, _score, status, answer, recalled, [first, second]) => {
          const onExit = renderPractice(notDueView({ status }));
          expect(
            screen.getByText("Recite the whole passage from memory"),
          ).toBeInTheDocument();
          expect(
            screen.getByText("2 verses · whole passage"),
          ).toBeInTheDocument();
          expect(
            await screen.findByRole("button", { name: "Need a refresher?" }),
          ).toBeInTheDocument();
          await waitFor(() => expect(answerBox()).toHaveFocus());

          await check(answer);
          expect(await screen.findByText(recalled)).toBeInTheDocument();
          expect(
            screen.getByText(
              "This was just practice, so your progress didn't change.",
            ),
          ).toBeInTheDocument();
          // No post-miss offer, held miss or early review.
          expect(
            screen.queryByRole("button", { name: /refresher/ }),
          ).toBeNull();
          expect(notePracticeRecital).toHaveBeenCalledTimes(1);
          expect(notePracticeRecital).toHaveBeenCalledWith(
            expect.objectContaining({
              packId: PACK_ID,
              verseScores: scores(first, second),
            }),
          );
          expectNothingCounted();
          await waitFor(() =>
            expect(
              screen.getByRole("button", { name: /Continue/ }),
            ).toHaveFocus(),
          );
          await continueBack(onExit);
        },
      );

      it.each([
        ["a pass", FULL, /100% correct/, [100, 100], false],
        ["a miss", WEAK_TWO, /65% correct/, [100, 25], true],
      ] as const)(
        "R40: its refresher is practice only at both steps, ending on %s, then Continue returns",
        async (_label, answer, recalled, [first, second], offersTryAnother) => {
          const onExit = renderPractice(
            notDueView({ shakyVerses: [verse(2)] }),
          );
          await clickButton("Need a refresher?");
          await expectFreshStep("Refresh · First letters · 1 of 2");
          // Only the remembered shaky verse 2; verse 1 before it stays blank.
          expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);

          await check("The Lord");
          await clickButton(/Continue/);
          await expectFreshStep("Refresh · First letters · 2 of 3");
          // A hinted 100% never clears shakiness.
          await check(FULL);
          expect(notePracticeRecital).not.toHaveBeenCalled();
          await clickButton(/Continue/);
          await expectFreshStep("Refresh · From memory · 3 of 3");
          expect(
            screen.getByText("Now try it without the hints."),
          ).toBeInTheDocument();
          expect(screen.queryByLabelText("Hint")).toBeNull();

          await check(answer);
          expect(await screen.findByText(recalled)).toBeInTheDocument();
          expect(
            screen.getByText(
              "This was just practice, so your progress didn't change.",
            ),
          ).toBeInTheDocument();
          expect(notePracticeRecital).toHaveBeenCalledTimes(1);
          expect(notePracticeRecital).toHaveBeenCalledWith(
            expect.objectContaining({ verseScores: scores(first, second) }),
          );
          // Try another shows under 100% only.
          expect(
            screen.queryByRole("button", { name: "Try another refresher" }) !==
              null,
          ).toBe(offersTryAnother);
          expectNothingCounted();
          await continueBack(onExit);
        },
      );

      it("R40: another refresher from its result stays practice only", async () => {
        const onExit = renderPractice(notDueView());
        await clickButton("Need a refresher?");
        await check(FULL);
        await clickButton(/Continue/);
        await check(WEAK_TWO);
        await clickButton("Try another refresher");
        await expectFreshStep("Refresh · First letters · 1 of 2");
        await check(FULL);
        await clickButton(/Continue/);
        await screen.findByText("Refresh · From memory · 2 of 2");
        await check(FULL);
        await screen.findByText(
          "This was just practice, so your progress didn't change.",
        );
        expect(notePracticeRecital).toHaveBeenCalledTimes(2);
        expect(
          screen.queryByRole("button", { name: "Try another refresher" }),
        ).toBeNull();
        expectNothingCounted();
        await continueBack(onExit);
      });

      it("R40: First letters hints every verse when none is shaky or when all are (AC9)", async () => {
        renderPractice(notDueView());
        await clickButton("Need a refresher?");
        await screen.findByText("Refresh · First letters · 1 of 2");
        expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
        cleanup();

        renderPractice(notDueView({ shakyVerses: [verse(1), verse(2)] }));
        await clickButton("Need a refresher?");
        await screen.findByText("Refresh · First letters · 1 of 2");
        expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      });

      it("R40: a failed shaky-verse save keeps the practice result, with no error or retry", async () => {
        notePracticeRecital.mockRejectedValue(new Error("offline"));
        const onExit = renderPractice(notDueView({ shakyVerses: [verse(2)] }));
        await check(FULL);
        expect(await screen.findByText(/100% correct/)).toBeInTheDocument();
        expect(
          screen.getByText(
            "This was just practice, so your progress didn't change.",
          ),
        ).toBeInTheDocument();
        expect(screen.queryByRole("alert")).toBeNull();
        expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
        await continueBack(onExit);
        expect(notePracticeRecital).toHaveBeenCalledTimes(1);
      });

      it("R40: Back out of its refresher counts nothing and uses the session exit", async () => {
        const onExit = renderPractice(notDueView());
        await clickButton("Need a refresher?");
        await check(FULL);
        await clickButton(/Continue/);
        await screen.findByText("Refresh · From memory · 2 of 2");
        await clickButton("Back to Memory");
        expect(onExit).toHaveBeenCalledTimes(1);
        expect(notePracticeRecital).not.toHaveBeenCalled();
        expectNothingCounted();
      });
    });

    describe("S12: stale passage prompt (R48)", () => {
      const REFRESH_FIRST = "Refresh it first";
      const reviews = (...accuracies: number[]) =>
        accuracies.map((accuracy, index) => ({
          accuracy,
          createdAt: getSessionNow() - (index + 1) * DAY_MS,
        }));
      // Due 8 days ago on a 2-day gap: stale by time.
      const staleDue = () =>
        reviewView({ dueAt: getSessionNow() - 8 * DAY_MS });

      function renderPractice(view: PassageView) {
        return renderSession(view);
      }

      async function expectCueStack() {
        const sentence = await screen.findByText(
          "No hint text. Type the passage from memory — verse numbers not needed — then check your answer.",
        );
        const refreshFirst = screen.getByRole("button", {
          name: REFRESH_FIRST,
        });
        // Sentence, then only Refresh it first: no quiet link (AC10).
        expect(
          sentence.compareDocumentPosition(refreshFirst) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        expect(
          screen.queryByRole("button", { name: "Need a refresher?" }),
        ).toBeNull();
        // No tooltip.
        expect(refreshFirst).not.toHaveAttribute("aria-describedby");
        return refreshFirst;
      }

      async function expectLinkOnly() {
        expect(
          await screen.findByRole("button", { name: "Need a refresher?" }),
        ).toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
      }

      it("R48: reads only this passage's own review history", () => {
        renderReview();
        expect(recentReviews).toHaveBeenCalledWith({ packId: PACK_ID });
        cleanup();
        recentReviews.mockClear();
        // Learning never subscribes to it.
        renderSession(passageView(memorized()));
        expect(recentReviews).not.toHaveBeenCalled();
      });

      it("R48: a stale due passage stacks the cue; Refresh it first opens the counted refresher", async () => {
        renderReview(staleDue());
        const refreshFirst = await expectCueStack();
        refreshFirst.focus();
        await userEvent.keyboard("{Enter}");
        await expectFreshStep("Refresh · First letters · 1 of 2");
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
        await check(FULL);
        await clickButton(/Continue/);
        await expectFreshStep("Refresh · From memory · 2 of 2");
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
        await check(FULL);
        expect(recordAttempt).toHaveBeenCalledTimes(1);
        expect(recordAttempt).toHaveBeenCalledWith(
          expect.objectContaining({ refresherUsed: true, accuracy: 100 }),
        );
        expect(await screen.findByText(/^Next review /)).toBeInTheDocument();
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
        await clickButton(/Continue/);
        await screen.findByRole("heading", { name: "Review complete" });
        expect(screen.getByText("100% · Refresher used")).toBeInTheDocument();
        expect(notePracticeRecital).not.toHaveBeenCalled();
      });

      it("R48: two of the last three tries under 60% make a not-due passage stale; its cue opens practice", async () => {
        recentReviews.mockReturnValue(reviews(59, 100, 40));
        renderPractice(reviewView({ dueAt: savedDue() }));
        const refreshFirst = await expectCueStack();
        await userEvent.dblClick(refreshFirst);
        await expectFreshStep("Refresh · First letters · 1 of 2");
        await check(FULL);
        await clickButton(/Continue/);
        await screen.findByText("Refresh · From memory · 2 of 2");
        await check(FULL);
        expect(
          await screen.findByText(
            "This was just practice, so your progress didn't change.",
          ),
        ).toBeInTheDocument();
        expect(notePracticeRecital).toHaveBeenCalledTimes(1);
        expect(recordAttempt).not.toHaveBeenCalled();
        expect(holdAttempt).not.toHaveBeenCalled();
      });

      it.each([
        ["60% is not a stale miss", reviews(60, 59, 60), {}],
        ["only the newest three tries count", reviews(100, 100, 59, 40), {}],
        [
          "tries before Start over are ignored",
          reviews(59, 40, 30),
          { startedOverAt: getSessionNow() - DAY_MS / 2 },
        ],
        [
          "6 days overdue on a short gap is not stale",
          [],
          { dueAt: getSessionNow() - 6 * DAY_MS },
        ],
        [
          "its own longer gap must pass first",
          [],
          { dueAt: getSessionNow() - 9 * DAY_MS, intervalDays: 10 },
        ],
      ] as const)(
        "R48: not stale, link only: %s",
        async (_label, tries, extra) => {
          recentReviews.mockReturnValue([...tries]);
          renderReview(reviewView(extra));
          await expectLinkOnly();
        },
      );

      it("R48: stale at its own longer gap, overdue by exactly that gap", async () => {
        renderReview(
          reviewView({
            dueAt: getSessionNow() - 10 * DAY_MS,
            intervalDays: 10,
          }),
        );
        await expectCueStack();
      });

      it("R48: shows no link or cue until the history loads, and none while learning", async () => {
        recentReviews.mockReturnValue(LOADING);
        const { rerender } = renderReview(staleDue());
        await screen.findByText(/No hint text/);
        expect(
          screen.queryByRole("button", { name: "Need a refresher?" }),
        ).toBeNull();
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();

        recentReviews.mockReturnValue([]);
        rerender(
          <TooltipProvider delayDuration={0}>
            <PassageSession
              packId={PACK_ID}
              view={staleDue()}
              packName="Psalm 23"
              onExit={() => {}}
              endsAfterReview
            />
          </TooltipProvider>,
        );
        await expectCueStack();
        cleanup();

        // A warm-up while learning: never a cue, even on old misses.
        recentReviews.mockReturnValue(reviews(10, 10, 10));
        renderSession(passageView(memorized()));
        await screen.findByText(/No hint text/);
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
      });

      it("R48: the cue never appears once typing has started, but stays if already shown", async () => {
        recentReviews.mockReturnValue(LOADING);
        const view = staleDue();
        const ui = () => (
          <TooltipProvider delayDuration={0}>
            <PassageSession
              packId={PACK_ID}
              view={view}
              packName="Psalm 23"
              onExit={() => {}}
              endsAfterReview
            />
          </TooltipProvider>
        );
        const { rerender } = render(ui());
        await userEvent.type(
          await screen.findByLabelText("Your recited passage"),
          "The",
        );
        recentReviews.mockReturnValue([]);
        rerender(ui());
        await expectLinkOnly();
        cleanup();

        renderReview(staleDue());
        await expectCueStack();
        await userEvent.type(answerBox(), "The");
        expect(
          screen.getByRole("button", { name: REFRESH_FIRST }),
        ).toBeInTheDocument();
      });

      it("R48: shows no cue on a text error or a graded result", async () => {
        fetchChapters.mockRejectedValue(new Error("offline"));
        renderReview(staleDue());
        expect(
          await screen.findByText("Couldn't load verse text."),
        ).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
        expect(
          screen.queryByRole("button", { name: "Need a refresher?" }),
        ).toBeNull();
        cleanup();

        fetchChapters.mockResolvedValue([{ chapter: 23, data: psalm23 }]);
        renderReview(staleDue());
        await expectCueStack();
        await check(FULL);
        await screen.findByRole("button", { name: /Continue/ });
        expect(
          screen.queryByRole("button", { name: REFRESH_FIRST }),
        ).toBeNull();
        expect(
          screen.queryByRole("button", { name: "Need a refresher?" }),
        ).toBeNull();
      });
    });

    it("checks once on a double activation, with Enter and Shift+Enter", async () => {
      renderReview();
      await clickButton("Need a refresher?");
      await check(FULL);
      await clickButton(/Continue/);
      await screen.findByText("Refresh · From memory · 2 of 2");
      const box = answerBox();
      await userEvent.type(box, "The Lord{Shift>}{Enter}{/Shift}is");
      expect(box).toHaveValue("The Lord\nis");
      await userEvent.clear(box);
      await userEvent.paste(FULL);
      await userEvent.dblClick(
        screen.getByRole("button", { name: /Check answer/ }),
      );
      await screen.findByText(/^Next review /);
      expect(recordAttempt).toHaveBeenCalledTimes(1);
    });

    it("checks with Enter", async () => {
      renderReview();
      const box = await screen.findByLabelText("Your recited passage");
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /Check answer/ }),
        ).toBeDisabled(),
      );
      await userEvent.click(box);
      await userEvent.paste(FULL);
      await userEvent.keyboard("{Enter}");
      await screen.findByRole("button", { name: /Continue/ });
      expect(recordAttempt).toHaveBeenCalledTimes(1);
    });
  });
});
