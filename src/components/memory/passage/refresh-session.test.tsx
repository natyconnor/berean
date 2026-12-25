import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { verseAttemptAccuracy } from "@/components/study/study-attempt-quality";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { diffWords } from "@/lib/diff-words";
import { formatDueDay } from "@/lib/memorize-plan";
import { DAY_MS } from "@/lib/memory-scheduler";
import { PASSAGE_STEP_IN_PROGRESS_KEY } from "@/lib/passage-step-resume";
import { maskVerseText } from "@/lib/verse-hint";
import {
  answerBox,
  applyHeldAttempt,
  checkAndScore,
  checkAnswer,
  clickButton,
  expectFreshStep,
  fetchChapters,
  FULL,
  hintText,
  holdAttempt,
  introduceNext,
  longVerse,
  markCelebrated,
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
} from "@/test/passage-session-kit";

import {
  DONE_FOR_NOW_LABEL,
  NEXT_VERSE_PROMPT_COPY,
  SECTION_COMPLETE_COPY,
  WARMUP_PROMPT_COPY,
  WARMUP_SKIP_LABEL,
} from "./passage-session-model";
import { PassageSession } from "./passage-session";
import type { PassageView } from "./passage-session-types";
import type { PassageSummarySnapshot } from "./review-session-model";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const router = vi.hoisted(() => ({
  location: { href: "/memory/pack_1/review", state: {} },
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => router.navigate,
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select(router.location),
}));

// Refresh's first First letters step letters the first half of each hinted
// verse, so its hint is predictable here (the random pick is unit-tested).
vi.mock("@/lib/verse-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verse-hint")>()),
  seededRandom: () => () => 0,
}));

describe("RefreshSession", () => {
  beforeEach(mockPassageSession);

  describe("••• and summary Refresh (S13)", () => {
    const check = checkAnswer;
    const BACK = "Back to Psalm 23";
    const COUNTED = "This counted as today's review.";
    const PRACTICE_ONLY =
      "This was just practice, so your progress didn't change.";

    beforeEach(() => {
      mockMemorizedSaves();
      router.navigate.mockReset();
      router.navigate.mockResolvedValue(undefined);
      router.location = { href: "/memory/pack_1/review", state: {} };
    });

    function renderRefresh(
      refresh: "review" | "practice",
      view: PassageView = reviewView(),
    ) {
      const onExit = vi.fn();
      const utils = renderSession(view, onExit, {
        backLabel: BACK,
        endsAfterReview: refresh === "review",
        refresh,
      });
      return { onExit, ...utils };
    }

    /** First letters passed, now on the unhinted From memory step. */
    async function toFromMemory() {
      await check(FULL);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 2 of 2");
      expect(
        screen.getByText("Now try it without the hints."),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Hint")).toBeNull();
    }

    function expectNothingCounted() {
      expect(recordAttempt).not.toHaveBeenCalled();
      expect(holdAttempt).not.toHaveBeenCalled();
      expect(applyHeldAttempt).not.toHaveBeenCalled();
    }

    it("opens at First letters over the whole passage, never a cold prompt", async () => {
      let resolve: (value: ChapterResults) => void = () => {};
      fetchChapters.mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      );
      renderRefresh("review");
      expect(
        screen.getByText("Refresh · First letters · 1 of 2"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/No hint text/)).toBeNull();
      resolve([{ chapter: 23, data: psalm23 }]);
      await expectFreshStep("Refresh · First letters · 1 of 2");
      expect(screen.getByText("2 verses · whole passage")).toBeInTheDocument();
      expect(
        screen.getByText("Recite the whole passage from memory"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/No hint text/)).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
    });

    it.each(["review", "practice"] as const)(
      "hints every verse when none is shaky (%s)",
      async (refresh) => {
        renderRefresh(refresh);
        await screen.findByLabelText("Hint");
        expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      },
    );

    it("gives every word only to the fallback verses step 1 missed (F4)", async () => {
      renderRefresh("practice");
      await screen.findByLabelText("Hint");
      await check(`${PASSAGE_ONE} He makes`);
      expect(
        screen.getByText("Refresh · First letters · 1 of 3"),
      ).toBeInTheDocument();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      expect(hintText()).toBe(`${ONE_BLANK} ${TWO_EVERY}`);
    });

    it("hints only the shaky verses, never the verse before one", async () => {
      const { unmount } = renderRefresh(
        "review",
        reviewView({ shakyVerses: [verse(2)] }),
      );
      await screen.findByLabelText("Hint");
      expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);
      unmount();

      renderRefresh(
        "practice",
        reviewView({ shakyVerses: [verse(1), verse(2)] }),
      );
      await screen.findByLabelText("Hint");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
    });

    it("hints a shaky verse alone inside a multi-verse piece", async () => {
      renderRefresh(
        "review",
        reviewView({ pieces: onePiece(), shakyVerses: [verse(1)] }),
      );
      await screen.findByLabelText("Hint");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_BLANK}`);
    });

    it("hints every verse on Try another refresher too, as on the first round (AC9)", async () => {
      const { unmount } = renderRefresh("review");
      await toFromMemory();
      await check(WEAK_TWO);
      await clickButton("Try another refresher");
      await expectFreshStep("Refresh · First letters · 1 of 2");
      // The saved view marks nothing shaky: every verse, never all blanks.
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      unmount();

      renderRefresh("practice");
      await toFromMemory();
      await check(WEAK_TWO);
      await clickButton("Try another refresher");
      await expectFreshStep("Refresh · First letters · 1 of 2");
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
    });

    it("retries the every-word step without limit and counts nothing for it", async () => {
      renderRefresh("review");
      await check("The Lord");
      expect(screen.queryByText(COUNTED)).toBeNull();
      await clickButton(/Continue/);
      for (let round = 0; round < 3; round += 1) {
        await expectFreshStep("Refresh · First letters · 2 of 3");
        expect(hintText()).toBe(`${ONE_EVERY} ${TWO_EVERY}`);
        await check("The Lord");
        expect(await screen.findByText(/% correct/)).toBeInTheDocument();
        expect(screen.queryByText(COUNTED)).toBeNull();
        await clickButton(/Try again/);
      }
      await check(FULL);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 3 of 3");
      expectNothingCounted();
      expect(notePracticeRecital).not.toHaveBeenCalled();
    });

    it.each([
      ["100%", FULL, 100],
      ["94%", `${PASSAGE_ONE} He makes me lie down in green`, 94],
      ["65%", WEAK_TWO, 65],
      ["53%", PASSAGE_ONE, 53],
      ["0%", "nothing here matches", 0],
    ])(
      "counts a due From memory %s once, then goes back with no summary (R30)",
      async (_label, answer, accuracy) => {
        const { onExit } = renderRefresh("review");
        await toFromMemory();
        await check(answer);

        expect(
          await screen.findByText(
            `Next review ${formatDueDay(savedDue(), getSessionNow())}.`,
          ),
        ).toBeInTheDocument();
        expect(screen.getByText(COUNTED)).toBeInTheDocument();
        expect(screen.queryByText(PRACTICE_ONLY)).toBeNull();
        expect(recordAttempt).toHaveBeenCalledTimes(1);
        expect(recordAttempt).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: "review",
            accuracy,
            refresherUsed: true,
            replaceHeldId: undefined,
          }),
        );
        // No held cold miss, so no post-miss softening.
        expect(holdAttempt).not.toHaveBeenCalled();
        expect(notePracticeRecital).not.toHaveBeenCalled();
        expect(
          screen.queryByRole("button", { name: "Try another refresher" }),
        ).toSatisfy((offer) => (accuracy < 85 ? offer !== null : !offer));

        await clickButton(/Continue/);
        expect(onExit).toHaveBeenCalledTimes(1);
        expect(
          screen.queryByRole("heading", { name: "Review complete" }),
        ).toBeNull();
        expect(recordAttempt).toHaveBeenCalledTimes(1);
        expect(applyHeldAttempt).not.toHaveBeenCalled();
      },
    );

    it("shows no counted line or date until the save lands, then retries the same result", async () => {
      let finish: (value: PassageView) => void = () => {};
      recordAttempt
        .mockRejectedValueOnce(new Error("offline"))
        .mockReturnValueOnce(
          new Promise((done) => {
            finish = done;
          }),
        );
      const { onExit } = renderRefresh("review");
      await toFromMemory();
      await check(WEAK_TWO);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save your result. Please try again.",
      );
      expect(screen.queryByText(COUNTED)).toBeNull();
      expect(screen.queryByText(/^Next review /)).toBeNull();
      await userEvent.dblClick(
        screen.getByRole("button", { name: /Try again/ }),
      );
      expect(
        await screen.findByRole("button", { name: "Saving…" }),
      ).toBeDisabled();
      expect(screen.queryByText(COUNTED)).toBeNull();
      expect(recordAttempt).toHaveBeenCalledTimes(2);
      const [first, second] = recordAttempt.mock.calls as unknown[][];
      expect(second?.[0]).toEqual(first?.[0]);

      finish(
        passageView(memorized(), { status: "reviewing", dueAt: savedDue() }),
      );
      expect(await screen.findByText(COUNTED)).toBeInTheDocument();
      expect(onExit).not.toHaveBeenCalled();
      await clickButton(/Continue/);
      expect(onExit).toHaveBeenCalledTimes(1);
      expect(recordAttempt).toHaveBeenCalledTimes(2);
    });

    it.each(["First letters", "every-word First letters", "From memory"])(
      "counts nothing on Back from %s",
      async (step) => {
        const { onExit } = renderRefresh("review");
        await screen.findByLabelText("Hint");
        if (step === "From memory") await toFromMemory();
        if (step === "every-word First letters") {
          await check("The Lord");
          await clickButton(/Continue/);
          await expectFreshStep("Refresh · First letters · 2 of 3");
        }
        await userEvent.click(screen.getByRole("button", { name: BACK }));
        expect(onExit).toHaveBeenCalledTimes(1);
        expectNothingCounted();
        expect(notePracticeRecital).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["a not-due menu Refresh (R50)", "review" as const, savedDue],
      ["a summary Refresh (R51)", "practice" as const, savedDue],
      [
        "a summary Refresh even if due",
        "practice" as const,
        () => getSessionNow() - 1,
      ],
    ])(
      "keeps %s practice only, pass or miss",
      async (_label, refresh, dueAt) => {
        const { onExit } = renderRefresh(
          refresh,
          reviewView({ dueAt: dueAt() }),
        );
        await check("The Lord");
        await clickButton(/Continue/);
        await check(FULL);
        await clickButton(/Continue/);
        await expectFreshStep("Refresh · From memory · 3 of 3");
        // First letters never touches shaky metadata.
        expect(notePracticeRecital).not.toHaveBeenCalled();

        await check(WEAK_TWO);
        expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
        expect(screen.queryByText(COUNTED)).toBeNull();
        expect(screen.queryByText(/^Next review /)).toBeNull();
        expect(notePracticeRecital).toHaveBeenCalledWith(
          expect.objectContaining({ verseScores: scores(100, 25) }),
        );
        await clickButton("Try another refresher");
        await toFromMemory();
        await check(FULL);
        expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
        expect(notePracticeRecital).toHaveBeenLastCalledWith(
          expect.objectContaining({ verseScores: scores(100, 100) }),
        );
        // A 100% practice pass leaves only Continue.
        expect(
          screen.queryByRole("button", { name: "Try another refresher" }),
        ).toBeNull();

        await clickButton(/Continue/);
        expect(onExit).toHaveBeenCalledTimes(1);
        expectNothingCounted();
        expect(
          screen.queryByRole("heading", { name: "Review complete" }),
        ).toBeNull();
      },
    );

    it("adopts the shaky verses a practice recital leaves (AC29)", async () => {
      // The server cleared verse 1 at 85%+ and kept verse 2 at 84%.
      notePracticeRecital.mockResolvedValue(
        passageView(memorized(), {
          status: "reviewing",
          dueAt: savedDue(),
          shakyVerses: [verse(2)],
        }),
      );
      renderRefresh(
        "practice",
        reviewView({ dueAt: savedDue(), shakyVerses: [verse(1), verse(2)] }),
      );
      await toFromMemory();
      await check(WEAK_TWO);
      await clickButton("Try another refresher");
      await screen.findByText("Refresh · First letters · 1 of 2");
      expect(hintText()).toMatch(/^[_\s;.]+ H_ m____/);
      expect(hintText()).not.toMatch(/T__/);
    });

    it("keeps the practice result when shaky metadata can't save", async () => {
      notePracticeRecital.mockRejectedValue(new Error("offline"));
      renderRefresh("practice", reviewView({ dueAt: savedDue() }));
      await toFromMemory();
      await check(FULL);
      expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(
        screen.getByRole("button", { name: /Continue/ }),
      ).toBeInTheDocument();
    });

    describe("summary Refresh (R51)", () => {
      const refreshButton = () =>
        screen.findByRole("button", { name: "Refresh Psalm 23" });

      /** A finished review: its rows and accuracy, as they show. */
      async function finishedSummary(steps: () => Promise<void>) {
        const utils = renderReview();
        await steps();
        await clickButton(/Continue/);
        await screen.findByRole("heading", { name: "Review complete" });
        return utils;
      }

      function expectSummary(accuracy: string, line?: string) {
        expect(screen.getByText(accuracy)).toBeInTheDocument();
        expect(screen.getByText("Accuracy")).toBeInTheDocument();
        expect(
          screen.getByText("Psalm 23", { selector: "li p" }),
        ).toBeVisible();
        if (line) expect(screen.getByText(line)).toBeInTheDocument();
        expect(
          screen.getByText(
            `Next review ${formatDueDay(savedDue(), getSessionNow())}`,
          ),
        ).toBeInTheDocument();
      }

      it("offers it on a counted cold miss and on a bad miss", async () => {
        const { unmount } = await finishedSummary(() => check(WEAK_TWO));
        expectSummary("65%");
        expect(await refreshButton()).toBeInTheDocument();
        unmount();

        holdAttempt.mockClear();
        await finishedSummary(() => check("nothing here matches"));
        expectSummary("0%");
        expect(await refreshButton()).toBeInTheDocument();
      });

      it("offers it after a pre-try refresher's From memory miss", async () => {
        await finishedSummary(async () => {
          await clickButton("Need a refresher?");
          await check(FULL);
          await clickButton(/Continue/);
          await screen.findByText("Refresh · From memory · 2 of 2");
          await check(WEAK_TWO);
        });
        expectSummary("65%", "65% · Refresher used");
        expect(await refreshButton()).toBeInTheDocument();
      });

      it("goes by the last counted try: none after 65% → 100%", async () => {
        await finishedSummary(async () => {
          await check(WEAK_TWO);
          await clickButton("Need a refresher?");
          await check(FULL);
          await clickButton(/Continue/);
          await screen.findByText("Refresh · From memory · 2 of 2");
          await check(FULL);
        });
        expectSummary("83%", "65% → 100% · Refresher used");
        expect(
          screen.queryByRole("button", { name: "Refresh Psalm 23" }),
        ).toBeNull();
      });

      it("ends the row on a practice round without counting it", async () => {
        await finishedSummary(async () => {
          await clickButton("Need a refresher?");
          await check(FULL);
          await clickButton(/Continue/);
          await screen.findByText("Refresh · From memory · 2 of 2");
          await check(WEAK_TWO);
          await clickButton("Try another refresher");
          await check(FULL);
          await clickButton(/Continue/);
          await screen.findByText("Refresh · From memory · 2 of 2");
          await check(FULL);
        });
        // The 100% shows on the row but not the headline or Refresh.
        expectSummary("65%", "65% → 100% · Refresher used");
        expect(await refreshButton()).toBeInTheDocument();
      });

      it("hides it on a counted pass", async () => {
        await finishedSummary(() =>
          check(`${PASSAGE_ONE} He makes me lie down in green`),
        );
        expectSummary("94%");
        expect(
          screen.queryByRole("button", { name: "Refresh Psalm 23" }),
        ).toBeNull();
      });

      it("keeps the summary on its entry, then opens a practice-only Refresh", async () => {
        await finishedSummary(() => check(WEAK_TWO));
        await userEvent.click(await refreshButton());

        await waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(2));
        expect(router.navigate).toHaveBeenNthCalledWith(1, {
          href: "/memory/pack_1/review",
          replace: true,
          state: {
            sessionSummary: {
              kind: "passage",
              packId: PACK_ID,
              title: "Psalm 23",
              attempts: [expect.objectContaining({ accuracy: 65 })],
              dueAt: savedDue(),
              status: "reviewing",
            },
            refreshedPassage: PACK_ID,
          },
        });
        expect(router.navigate).toHaveBeenNthCalledWith(2, {
          href: "/memory/pack_1/practice?refresh=1&return=%2Fmemory",
          state: { summaryRefresh: true },
        });
      });

      it("shows the R34 error in the row, keeps the summary and focus, then retries into step 1", async () => {
        await finishedSummary(() => check(WEAK_TWO));
        const saves = [
          recordAttempt,
          holdAttempt,
          applyHeldAttempt,
          notePracticeRecital,
        ].map((mock) => mock.mock.calls.length);
        sessionStorage.clear();
        let fail: (error: Error) => void = () => {};
        let resolve: (value: ChapterResults) => void = () => {};
        fetchChapters
          .mockReturnValueOnce(
            new Promise((_, reject) => {
              fail = reject;
            }),
          )
          .mockReturnValueOnce(
            new Promise((done) => {
              resolve = done;
            }),
          );
        const button = await refreshButton();
        await userEvent.click(button);
        expect(button).toBeDisabled();
        // A browser drops focus from a button that turns disabled; jsdom
        // keeps it, so move it away as a browser would.
        act(() =>
          screen.getByRole("heading", { name: "Review complete" }).focus(),
        );
        expect(button).not.toHaveFocus();
        await act(async () => {
          fail(new Error("offline"));
          await Promise.resolve();
        });

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent(
          /^Couldn't start the refresher\. Please try again\.$/,
        );
        expect(screen.getAllByRole("alert")).toHaveLength(1);
        expect(alert.closest("li")).toContainElement(button);
        await waitFor(() => expect(button).toHaveFocus());
        expect(button).toBeEnabled();
        expectSummary("65%");
        expect(
          screen.getByRole("heading", { name: "Review complete" }),
        ).toBeInTheDocument();
        expect(router.navigate).not.toHaveBeenCalled();

        await userEvent.dblClick(button);
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("aria-busy", "true");
        expect(fetchChapters).toHaveBeenCalledTimes(3);
        resolve([{ chapter: 23, data: psalm23 }]);
        await waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(2));
        expect(screen.queryByRole("alert")).toBeNull();
        expect(
          [
            recordAttempt,
            holdAttempt,
            applyHeldAttempt,
            notePracticeRecital,
          ].map((mock) => mock.mock.calls.length),
        ).toEqual(saves);

        // The practice route it opened starts at First letters.
        const [, [opened]] = router.navigate.mock.calls as [
          unknown,
          [{ href: string }],
        ];
        expect(opened.href).toBe(
          "/memory/pack_1/practice?refresh=1&return=%2Fmemory",
        );
        cleanup();
        renderRefresh("practice", reviewView({ dueAt: savedDue() }));
        await expectFreshStep("Refresh · First letters · 1 of 2");
      });

      it.each(["a pass", "a miss", "Back"])(
        "comes back after %s to the same summary, focused on Refresh",
        async (journey) => {
          const first = await finishedSummary(() => check(WEAK_TWO));
          await userEvent.click(await refreshButton());
          await waitFor(() => expect(router.navigate).toHaveBeenCalledTimes(2));
          const [[{ state }]] = router.navigate.mock.calls as [
            [{ state: { sessionSummary: PassageSummarySnapshot } }],
          ];
          const snapshot = state.sessionSummary;
          first.unmount();
          const saves =
            recordAttempt.mock.calls.length + holdAttempt.mock.calls.length;

          // The practice-only Refresh, on its own history entry.
          const { onExit, unmount } = renderRefresh(
            "practice",
            reviewView({ dueAt: savedDue() }),
          );
          if (journey === "Back") {
            await screen.findByLabelText("Hint");
            await userEvent.click(screen.getByRole("button", { name: BACK }));
          } else {
            await toFromMemory();
            await check(journey === "a pass" ? FULL : WEAK_TWO);
            await screen.findByText(PRACTICE_ONLY);
            await clickButton(/Continue/);
          }
          expect(onExit).toHaveBeenCalledTimes(1);
          expect(router.navigate).toHaveBeenCalledTimes(2);
          expect(
            recordAttempt.mock.calls.length + holdAttempt.mock.calls.length,
          ).toBe(saves);
          unmount();

          // Back on the summary's entry, as the route restores it.
          router.location = {
            href: "/memory/pack_1/review",
            state: { sessionSummary: snapshot, refreshedPassage: PACK_ID },
          };
          render(
            <TooltipProvider delayDuration={0}>
              <PassageSession
                packId={PACK_ID}
                view={reviewView({ dueAt: savedDue() })}
                packName="Psalm 23"
                onExit={() => {}}
                endsAfterReview
                restoredSummary={snapshot}
              />
            </TooltipProvider>,
          );
          expect(
            screen.getByRole("heading", { name: "Review complete" }),
          ).not.toHaveFocus();
          expectSummary("65%");
          await waitFor(async () =>
            expect(await refreshButton()).toHaveFocus(),
          );
          expect(screen.queryByLabelText("Your recited passage")).toBeNull();
          expect(
            recordAttempt.mock.calls.length + holdAttempt.mock.calls.length,
          ).toBe(saves);
        },
      );
    });
  });

  describe("Learning passage ••• Refresh (S14)", () => {
    const check = checkAndScore;
    const BACK = "Back to Psalm 23";
    const PRACTICE_ONLY =
      "This was just practice, so your progress didn't change.";
    const STEP_ONE = "Refresh · First letters · 1 of 2";
    const STEP_TWO = "Refresh · From memory · 2 of 2";
    const VERSE_THREE =
      "He restores my soul. He leads me in paths of righteousness.";
    const LEARNED = `${PASSAGE_ONE} ${PASSAGE_TWO}`;
    const masked = (text: string, mode: "hidden" | "first-letters") =>
      maskVerseText(text, mode)
        .map((token) => token.text)
        .join("");

    /** The chapter as served: only `texts`, so later verses have no text. */
    function serveChapter(texts: readonly string[]) {
      fetchChapters.mockResolvedValue([
        {
          chapter: 23,
          data: {
            ...psalm23,
            verses: texts.map((text, index) => ({ number: index + 1, text })),
          },
        },
      ]);
    }

    /**
     * Verse 1 solid, verse 2 attached, verse 3 being learned, verse 4 not
     * reached. Only verses 1–2 have text, so loading more would fail.
     */
    function learningView(
      extra?: Partial<PassageView>,
      texts: readonly string[] = [PASSAGE_ONE, PASSAGE_TWO],
    ): PassageView {
      serveChapter(texts);
      const now = getSessionNow();
      return passageView(
        [
          piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
          piece(1, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
          piece(2, "learning", { learnStage: 1, dueAt: now }),
          piece(3, "unreached"),
        ],
        { lastSessionAt: now - 60_000, ...extra },
      );
    }

    function renderRefresh(view: PassageView = learningView()) {
      const onExit = vi.fn();
      const utils = renderSession(view, onExit, {
        backLabel: BACK,
        refresh: "practice",
      });
      return { onExit, ...utils };
    }

    /** No mutation ran: nothing about the passage was saved. */
    function expectNothingSaved() {
      expect(introduceNext).not.toHaveBeenCalled();
      expect(recordAttempt).not.toHaveBeenCalled();
      expect(holdAttempt).not.toHaveBeenCalled();
      expect(applyHeldAttempt).not.toHaveBeenCalled();
      expect(notePracticeRecital).not.toHaveBeenCalled();
      expect(markCelebrated).not.toHaveBeenCalled();
    }

    it("opens at First letters over the learned verses only, with no warm-up chrome", async () => {
      renderRefresh();
      await expectFreshStep(STEP_ONE);
      // The learned verses' title, never "whole passage" for a prefix.
      expect(screen.getByText("Psalm 23:1–2")).toBeInTheDocument();
      expect(
        screen.getByText("Type this part from memory"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/whole passage/)).toBeNull();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      expect(screen.queryByText(WARMUP_SKIP_LABEL)).toBeNull();
      expect(
        screen.queryByRole("status", { name: /Session phase/ }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Need a refresher?" }),
      ).toBeNull();
      // Every learned verse is hinted (none is shaky); verse 3, in progress,
      // and verse 4, unreached, never appear.
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      expect(screen.queryByText(/restores/)).toBeNull();

      // The answer is the learned verses: typing them is 100%.
      await check(LEARNED);
      expect(screen.getByText("100% correct")).toBeInTheDocument();
    });

    it("covers a single learned verse alone", async () => {
      const now = getSessionNow();
      serveChapter([PASSAGE_ONE]);
      renderRefresh(
        passageView([
          piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
          piece(1, "learning", { learnStage: 1, dueAt: now }),
        ]),
      );
      await expectFreshStep(STEP_ONE);
      expect(screen.getByText("Psalm 23:1")).toBeInTheDocument();
      expect(hintText()).toBe(ONE_HALF);
      await check(PASSAGE_ONE);
      expect(screen.getByText("100% correct")).toBeInTheDocument();
    });

    it("hints only the shaky learned verses, every other learned word blank", async () => {
      renderRefresh(learningView({ shakyVerses: [verse(2)] }));
      await expectFreshStep(STEP_ONE);
      expect(hintText()).toBe(`${ONE_BLANK} ${TWO_HALF}`);
    });

    it.each([
      ["only the verse in progress", [verse(3)]],
      ["only an unreached verse", [verse(4)]],
      ["none", []],
    ])(
      "hints every learned verse when the shaky ones are %s",
      async (_label, shakyVerses) => {
        renderRefresh(
          learningView({ shakyVerses }, [
            PASSAGE_ONE,
            PASSAGE_TWO,
            VERSE_THREE,
            "Even though I walk through the valley.",
          ]),
        );
        await expectFreshStep(STEP_ONE);
        expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      },
    );

    it("every-word First letters at 84% reads Try again and at 85% Continue; From memory is unhinted and ends practice only", async () => {
      const long = [longVerse(1), longVerse(2)];
      const full = long.join(" ");
      const typedAt = (percent: number) => {
        const words = full.split(" ");
        for (let count = words.length; count > 0; count -= 1) {
          const typed = words.slice(0, count).join(" ");
          if (verseAttemptAccuracy(diffWords(typed, full)) === percent) {
            return typed;
          }
        }
        throw new Error(`No prefix scores ${percent}%`);
      };
      const { onExit } = renderRefresh(learningView(undefined, long));
      await expectFreshStep(STEP_ONE);
      // 84% overall with verse 2 under 85%: Continue only, to every word on
      // verse 2 alone.
      await check(typedAt(84));
      expect(screen.queryByText(PRACTICE_ONLY)).toBeNull();
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      expect(hintText()).toBe(
        `${masked(long[0], "hidden")} ${masked(long[1], "first-letters")}`,
      );
      await check(typedAt(84));
      await clickButton(/Try again/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      await check(typedAt(85));
      await clickButton(/Continue/);

      await expectFreshStep("Refresh · From memory · 3 of 3");
      expect(
        screen.getByText("Now try it without the hints."),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Hint")).toBeNull();
      await check(typedAt(30));
      expect(screen.getByText(PRACTICE_ONLY)).toBeInTheDocument();
      // Just the score, the closing and Continue.
      for (const name of [
        /Refresh/,
        "Try another refresher",
        "Need a refresher?",
        /Try again/,
      ]) {
        expect(screen.queryByRole("button", { name })).toBeNull();
      }
      expect(screen.queryByText("This counted as today's review.")).toBeNull();
      expect(screen.queryByText(/^Next review /)).toBeNull();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );

      await clickButton(/Continue/);
      expect(onExit).toHaveBeenCalledTimes(1);
      expectNothingSaved();
    });

    it("Continue after a pass leaves straight to the passage page", async () => {
      const { onExit } = renderRefresh();
      await expectFreshStep(STEP_ONE);
      await check(LEARNED);
      await clickButton(/Continue/);
      await expectFreshStep(STEP_TWO);
      await check(LEARNED);
      expect(screen.getByText(PRACTICE_ONLY)).toBeInTheDocument();
      await clickButton(/Continue/);
      expect(onExit).toHaveBeenCalledTimes(1);
      // No Learning screen flashes up on the way out.
      expect(screen.queryByText(NEXT_VERSE_PROMPT_COPY)).toBeNull();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      expectNothingSaved();
    });

    it.each(["First letters", "From memory"])(
      "Back during %s leaves to the passage page and saves nothing",
      async (step) => {
        // A Learning step left in progress in this tab stays as it was.
        const marker = JSON.stringify({
          packId: PACK_ID,
          origin: performance.timeOrigin - 1,
        });
        sessionStorage.setItem(PASSAGE_STEP_IN_PROGRESS_KEY, marker);
        const { onExit, unmount } = renderRefresh();
        await expectFreshStep(STEP_ONE);
        if (step === "From memory") {
          await check(LEARNED);
          await clickButton(/Continue/);
          await expectFreshStep(STEP_TWO);
          await userEvent.type(answerBox(), "The Lord");
        } else {
          await userEvent.type(answerBox(), "The Lord");
        }
        await clickButton(BACK);
        expect(onExit).toHaveBeenCalledTimes(1);
        unmount();
        window.dispatchEvent(new Event("pagehide"));
        expectNothingSaved();
        expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).toBe(
          marker,
        );
      },
    );

    it("keeps its own window on a passage mid-section, with no Learning panels", async () => {
      // Verse 2 just finished section 1: the Learning session would offer
      // Section complete here.
      serveChapter([PASSAGE_ONE, PASSAGE_TWO]);
      const now = getSessionNow();
      renderRefresh(
        passageView([
          piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
          piece(1, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
          piece(2, "unreached", { sectionIndex: 1 }),
        ]),
      );
      await expectFreshStep(STEP_ONE);
      expect(screen.queryByText(SECTION_COMPLETE_COPY)).toBeNull();
      expect(screen.queryByText(NEXT_VERSE_PROMPT_COPY)).toBeNull();
      expect(screen.queryByText(DONE_FOR_NOW_LABEL)).toBeNull();
      expect(screen.getByText("Psalm 23:1–2")).toBeInTheDocument();
      expectNothingSaved();
    });

    it("shows the text error with Retry, and no score, until the text loads", async () => {
      const view = learningView();
      fetchChapters.mockRejectedValueOnce(new Error("offline"));
      renderRefresh(view);
      expect(
        await screen.findByText("Couldn't load verse text."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/% correct/)).toBeNull();
      expect(
        screen.getByRole("button", { name: /Check answer/ }),
      ).toBeDisabled();
      await clickButton("Retry");
      await screen.findByLabelText("Hint");
      expect(screen.getByText(STEP_ONE)).toBeInTheDocument();
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      expectNothingSaved();
    });

    it("leaves S15's warm-up refresher hinting its whole range, shaky or not", async () => {
      serveChapter([PASSAGE_ONE, PASSAGE_TWO, VERSE_THREE]);
      const now = getSessionNow();
      render(
        <TooltipProvider delayDuration={0}>
          <PassageSession
            packId={PACK_ID}
            view={passageView(
              [
                piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
                piece(1, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
                piece(2, "learning", { learnStage: 1, dueAt: now }),
              ],
              { lastSessionAt: now - 60_000, shakyVerses: [verse(2)] },
            )}
            packName="Psalm 23"
            onExit={() => {}}
          />
        </TooltipProvider>,
      );
      await clickButton("Need a refresher?");
      await expectFreshStep(STEP_ONE);
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
    });
  });
});
