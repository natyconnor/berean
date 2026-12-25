import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { verseAttemptAccuracy } from "@/components/study/study-attempt-quality";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getSessionNow } from "@/hooks/use-live-now";
import { diffWords } from "@/lib/diff-words";
import { DAY_MS, requiredRepsFor } from "@/lib/memory-scheduler";
import { compositeHintForWindow } from "@/lib/passage-frontier";
import type { PassagePiece } from "@/lib/passage-pieces";
import { PASSAGE_STEP_IN_PROGRESS_KEY } from "@/lib/passage-step-resume";
import { testerSectionRecitalPacks } from "@/lib/preview-passage-seed";
import {
  answerBox,
  applyHeldAttempt,
  checkAndScore as check,
  clearSaves,
  clickButton,
  expectFreshStep,
  fetchChapters,
  hintText,
  holdAttempt,
  introduceNext,
  LETTERS,
  longVerse,
  mockPassageSession,
  notePracticeRecital,
  ONE_HALF,
  PACK_ID,
  PASSAGE_ONE,
  PASSAGE_TWO,
  passageView,
  piece,
  practicedDueView,
  psalm23,
  recordAttempt,
  renderSession,
  TWO_HALF,
  type ChapterResults,
} from "@/test/passage-session-kit";

import {
  CONNECT_RECITE_LABEL,
  SECTION_RECITE_LABEL,
  WARMUP_PROMPT_COPY,
  WARMUP_SKIP_LABEL,
} from "./passage-session-model";
import { PassageSession } from "./passage-session";
import type { PassageView } from "./passage-session-types";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/pack_1/learn", state: {} }),
}));

// Refresh's first First letters step letters the first half of each hinted
// verse, so its hint is predictable here (the random pick is unit-tested).
vi.mock("@/lib/verse-hint", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verse-hint")>()),
  seededRandom: () => () => 0,
}));

describe("LearnSession refresher and Fix a tricky spot", () => {
  beforeEach(mockPassageSession);

  describe("Learning passage refresher (S15)", () => {
    const LINK = "Need a refresher?";
    const TOOLTIP = "Do a refresher on this passage for some more practice.";
    const PRACTICE_ONLY =
      "This was just practice, so your progress didn't change.";
    const STEP_ONE = "Refresh · First letters · 1 of 2";
    const STEP_TWO = "Refresh · From memory · 2 of 2";
    const VERSE_THREE =
      "He restores my soul. He leads me in paths of righteousness.";
    const WARMUP = `${PASSAGE_ONE} ${PASSAGE_TWO}`;
    const LONG = [1, 2, 3, 4, 5].map(longVerse);
    const LONG_PAIR = `${LONG[0]} ${LONG[1]}`;
    const lettered = (word: string) => word[0].padEnd(word.length, "_");
    const blank = (word: string) => "_".repeat(word.length);
    /** An unpunctuated verse's step 1 hint: its first half lettered. */
    const longHalf = (text: string) => {
      const words = text.split(" ");
      const hinted = Math.ceil(words.length / 2);
      return words
        .map((word, index) => (index < hinted ? lettered(word) : blank(word)))
        .join(" ");
    };
    const longEvery = (text: string) => text.split(" ").map(lettered).join(" ");
    const longBlank = (text: string) => text.split(" ").map(blank).join(" ");

    const queryLink = () => screen.queryByRole("button", { name: LINK });

    const chapter = (texts: readonly string[]) => [
      {
        chapter: 23,
        data: {
          ...psalm23,
          verses: texts.map((text, index) => ({ number: index + 1, text })),
        },
      },
    ];

    function serveChapter(texts: readonly string[]) {
      fetchChapters.mockResolvedValue(chapter(texts));
    }

    /** Learning passage: verses 1–2 learned, verse 3 being learned. */
    function warmup(
      attachments: ["attached" | "solid", "attached" | "solid"],
      texts: readonly string[] = [PASSAGE_ONE, PASSAGE_TWO, VERSE_THREE],
    ): PassageView {
      serveChapter(texts);
      const now = getSessionNow();
      const learned = (attachment: "attached" | "solid") => ({
        learnStage: attachment === "solid" ? 3 : 2,
        dueAt: now + DAY_MS,
      });
      const view = passageView(
        [
          piece(0, attachments[0], learned(attachments[0])),
          piece(1, attachments[1], learned(attachments[1])),
          piece(2, "learning", { learnStage: 1, dueAt: now }),
        ],
        { lastSessionAt: now - 60_000 },
      );
      // The server echoes the same passage back, as a warm-up try changes
      // no piece.
      recordAttempt.mockResolvedValue(view);
      return view;
    }

    /**
     * Verses 1–3 learned (the whole warm-up, at 120 words), verse 4 being
     * learned. A miss keeps verses 1–3 and blanks only what was missed.
     */
    function longWarmup(): PassageView {
      serveChapter(LONG.slice(0, 4));
      const now = getSessionNow();
      const solid = (index: number) =>
        piece(index, "solid", { learnStage: 3, dueAt: now + DAY_MS });
      const view = passageView(
        [solid(0), solid(1), solid(2), piece(3, "learning", { dueAt: now })],
        { lastSessionAt: now - 60_000 },
      );
      recordAttempt.mockResolvedValue(view);
      return view;
    }
    const LONG_WARMUP = LONG.slice(0, 3).join(" ");

    /** Reopen mid-step, so the session starts on the due new verse. */
    function resumeMidStep() {
      sessionStorage.setItem(
        PASSAGE_STEP_IN_PROGRESS_KEY,
        JSON.stringify({ packId: PACK_ID, origin: performance.timeOrigin - 1 }),
      );
    }

    /** Verse 2 finishes section 1 on this From memory try. */
    function sectionView(): PassageView {
      serveChapter(LONG.slice(0, 3));
      resumeMidStep();
      const now = getSessionNow();
      const second = (attachment: "attached" | "solid") =>
        piece(1, attachment, {
          learnStage: 3,
          stageReps: requiredRepsFor(3, 40) - 1,
          dueAt: now,
        });
      recordAttempt.mockResolvedValue(
        passageView([
          piece(0, "solid", { learnStage: 3 }),
          second("solid"),
          piece(2, "unreached", { sectionIndex: 1 }),
        ]),
      );
      return passageView([
        piece(0, "solid", { learnStage: 3 }),
        second("attached"),
        piece(2, "unreached", { sectionIndex: 1 }),
      ]);
    }

    /** Verse 1 clears Challenge next to verse 2: Connect verses 1–2. */
    function connectView(): PassageView {
      serveChapter(LONG.slice(0, 2));
      resumeMidStep();
      const now = getSessionNow();
      recordAttempt.mockResolvedValue(
        passageView([
          piece(0, "attached", { learnStage: 3, dueAt: now + DAY_MS }),
          piece(1, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
        ]),
      );
      return passageView([
        piece(0, "attached", {
          learnStage: 2,
          stageReps: requiredRepsFor(2, 40) - 1,
          dueAt: now,
        }),
        piece(1, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
      ]);
    }

    /** The leading words of `full` that score exactly `percent`. */
    function typedAt(full: string, percent: number): string {
      const words = full.split(" ");
      for (let count = words.length; count > 0; count -= 1) {
        const typed = words.slice(0, count).join(" ");
        if (verseAttemptAccuracy(diffWords(typed, full)) === percent) {
          return typed;
        }
      }
      throw new Error(`No prefix scores ${percent}%`);
    }

    /** `full` less its last word: a passing try under 100%. */
    const allButLast = (full: string) => full.split(" ").slice(0, -1).join(" ");

    /** First letters, then From memory (`full` by default); ends on the closing. */
    async function runRefresher(full: string, fromMemory = full) {
      await expectFreshStep(STEP_ONE);
      await check(full);
      await clickButton(/Continue/);
      await expectFreshStep(STEP_TWO);
      await check(fromMemory);
      expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );
    }

    /** Only the logged try reaches the server, and nothing else is called. */
    function expectOnlyLoggedTries(count: number) {
      expect(recordAttempt).toHaveBeenCalledTimes(count);
      expect(holdAttempt).not.toHaveBeenCalled();
      expect(applyHeldAttempt).not.toHaveBeenCalled();
      expect(notePracticeRecital).not.toHaveBeenCalled();
      expect(introduceNext).not.toHaveBeenCalled();
    }

    function header(name: string) {
      return screen.getByRole("status", { name: `Session phase: ${name}` });
    }

    it("R32: puts the link under the empty warm-up hint and refreshes exactly the warm-up verses", async () => {
      renderSession(warmup(["solid", "solid"]));
      const sentence = await screen.findByText(
        /^No hint text\. Type the passage/,
      );
      const link = await screen.findByRole("button", { name: LINK });
      expect(sentence.parentElement).toBe(link.parentElement);
      expect(
        sentence.compareDocumentPosition(link) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();

      await userEvent.click(link);
      await expectFreshStep(STEP_ONE);
      // Half first letters on each warm-up verse, nothing from verse 3.
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
      expect(hintText()).not.toMatch(/r_______/);
      expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
      expect(answerBox()).toHaveAttribute(
        "placeholder",
        "Type the passage from memory",
      );
      // The range is fixed while refreshing: no start buttons, no link.
      expect(
        screen.queryByRole("button", { name: WARMUP_SKIP_LABEL }),
      ).toBeNull();
      expect(queryLink()).toBeNull();
    });

    it("R32: keeps a partial warm-up hint as it is, with the link beneath it", async () => {
      const view = warmup(["solid", "attached"]);
      renderSession(view);
      const hint = await screen.findByLabelText("Hint");
      expect(hint.textContent).toBe(
        compositeHintForWindow(view.pieces, 0, 2, [
          PASSAGE_ONE,
          PASSAGE_TWO,
          VERSE_THREE,
        ]),
      );
      const link = await screen.findByRole("button", { name: LINK });
      expect(
        hint.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(hint.closest(".rounded-xl")).toContainElement(link);

      await userEvent.click(link);
      await expectFreshStep(STEP_ONE);
      // Half first letters on each verse now, including the one the hint had
      // hidden.
      expect(hintText()).toBe(`${ONE_HALF} ${TWO_HALF}`);
    });

    it("R32: refreshes a warm-up widened to the beginning of the passage, with nothing cut off", async () => {
      serveChapter(LONG);
      const now = getSessionNow();
      const solid = (index: number) =>
        piece(index, "solid", { learnStage: 3, dueAt: now + DAY_MS });
      const view = passageView(
        [solid(0), solid(1), solid(2), solid(3), piece(4, "learning")],
        { lastSessionAt: now - 60_000 },
      );
      renderSession(view);
      await clickButton("From the beginning of the passage");
      await clickButton(LINK);
      await expectFreshStep(STEP_ONE);
      // Each verse gets its own half, not one half over the joined text.
      expect(hintText()).toBe(LONG.slice(0, 4).map(longHalf).join(" "));
    });

    it("R32: offers a refresher under 85% with focus on Continue, and none at 85% or 100%", async () => {
      const first = renderSession(
        warmup(["solid", "solid"], [...LONG.slice(0, 2), VERSE_THREE]),
      );
      await check(typedAt(LONG_PAIR, 84));
      expect(screen.getByText(/84% correct/)).toBeInTheDocument();
      const offer = screen.getByRole("button", { name: LINK });
      expect(screen.getByText(TOOLTIP)).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );
      expect(offer).not.toHaveFocus();
      first.unmount();

      for (const percent of [85, 100]) {
        const run = renderSession(
          warmup(["solid", "solid"], [...LONG.slice(0, 2), VERSE_THREE]),
        );
        await check(typedAt(LONG_PAIR, percent));
        expect(
          screen.getByText(new RegExp(`^${percent}% correct`)),
        ).toBeInTheDocument();
        expect(queryLink()).toBeNull();
        run.unmount();
      }
    });

    it("R32: a pre-try refresher under 100% counts nothing and resumes the unattempted warm-up", async () => {
      renderSession(warmup(["solid", "solid"]));
      await clickButton(LINK);
      await runRefresher(WARMUP, allButLast(WARMUP));
      expect(screen.getByText(/^9\d% correct/)).toBeInTheDocument();
      expectOnlyLoggedTries(0);

      await clickButton(/Continue/);
      // Back on the same warm-up, untried and with no refresher state left.
      expect(header("Warm up")).toBeInTheDocument();
      await waitFor(() => expect(answerBox()).toHaveFocus());
      expect(answerBox()).toHaveValue("");
      expect(
        screen.getByText(/^No hint text\. Type the passage/),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Hint")).toBeNull();
      expect(screen.queryByText(/Refresh ·/)).toBeNull();
      expect(screen.queryByText(PRACTICE_ONLY)).toBeNull();
      expect(screen.getByRole("button", { name: LINK })).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: WARMUP_SKIP_LABEL }),
      ).toBeInTheDocument();
      expectOnlyLoggedTries(0);

      // The warm-up try itself is then logged once, as on main.
      await check(WARMUP);
      expect(recordAttempt).toHaveBeenCalledTimes(1);
      expect(recordAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "rope", accuracy: 100 }),
      );
    });

    it("#403: a pre-try refresher at 100% counts as the warm-up and Continue opens the day's step", async () => {
      renderSession(warmup(["solid", "solid"]));
      await clickButton(LINK);
      await runRefresher(WARMUP);
      expect(screen.getByText(/^100% correct/)).toBeInTheDocument();
      // A 100% practice refresher offers only Continue (#381).
      expect(screen.queryByRole("button", { name: /Try another/ })).toBeNull();

      await clickButton(/Continue/);
      expect(header("First letters")).toBeInTheDocument();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      expect(screen.queryByText(/Refresh ·/)).toBeNull();
      expect(screen.queryByText(PRACTICE_ONLY)).toBeNull();
      // The refresher try is still practice only: nothing is saved.
      expectOnlyLoggedTries(0);
      expect(
        sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY),
      ).not.toBeNull();
    });

    it("#403: a reload after a 100% warm-up refresher resumes the day's step", async () => {
      const first = renderSession(warmup(["solid", "solid"]));
      await clickButton(LINK);
      await runRefresher(WARMUP);
      await clickButton(/Continue/);
      expect(header("First letters")).toBeInTheDocument();

      // A reload runs no unmount cleanup: the marker stays, from an older
      // page load.
      const marker = JSON.parse(
        sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY) ?? "null",
      ) as { packId: string };
      first.unmount();
      sessionStorage.setItem(
        PASSAGE_STEP_IN_PROGRESS_KEY,
        JSON.stringify({ ...marker, origin: performance.timeOrigin - 1 }),
      );
      renderSession(warmup(["solid", "solid"]));

      expect(header("First letters")).toBeInTheDocument();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      expectOnlyLoggedTries(0);
    });

    it("leaves no in-progress marker while fixing a tricky spot in the warm-up", async () => {
      renderSession(longWarmup());
      await check(LONG_PAIR);
      await clickButton(/Continue/);

      expect(header("Fix a tricky spot")).toBeInTheDocument();
      expect(sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY)).toBeNull();
    });

    it("R32: a post-miss refresher leaves the logged try and its next screen as they were", async () => {
      // Without the refresher: the miss, then Continue.
      const control = renderSession(longWarmup());
      await check(LONG_PAIR);
      expect(screen.getByText(/67% correct/)).toBeInTheDocument();
      await clickButton(/Continue/);
      expect(header("Fix a tricky spot")).toBeInTheDocument();
      expect(screen.getByText("Try this part again")).toBeInTheDocument();
      const loggedTry = recordAttempt.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expectOnlyLoggedTries(1);
      control.unmount();
      clearSaves();

      // The same miss, then the refresher, then Continue.
      renderSession(longWarmup());
      await check(LONG_PAIR);
      await clickButton(LINK);
      // The refresher covers the warm-up's verses 1–3, not the tricky spot,
      // and the tricky spot's starting hint stays out of it.
      await expectFreshStep(STEP_ONE);
      expect(hintText()).toBe(LONG.slice(0, 3).map(longHalf).join(" "));
      expect(screen.queryByText("Try this part again")).toBeNull();
      const noRepairCue = () => {
        expect(screen.queryByLabelText("Starting hint")).toBeNull();
        expect(screen.queryByLabelText("Pick up after")).toBeNull();
      };
      noRepairCue();
      // Step 1 under 85% continues to every word on the verses it missed
      // (verse 1 passed); a miss there reads Try again, a pass Continue.
      await check(LONG[0]);
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      expect(hintText()).toBe(
        [longBlank(LONG[0]), longEvery(LONG[1]), longEvery(LONG[2])].join(" "),
      );
      noRepairCue();
      await check("baa");
      await clickButton(/Try again/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      await check(LONG_WARMUP);
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 3 of 3");
      noRepairCue();
      await check(LONG_WARMUP);
      expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
      expectOnlyLoggedTries(1);

      // A 100% From memory counts as the warm-up: on to the day's step (#403).
      await clickButton(/Continue/);
      expect(header("Read")).toBeInTheDocument();
      expect(screen.queryByText("Try this part again")).toBeNull();
      expectOnlyLoggedTries(1);
      const refreshedTry = recordAttempt.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      const logged = ({
        kind,
        quality,
        accuracy,
        pieceIndex,
      }: Record<string, unknown>) => ({ kind, quality, accuracy, pieceIndex });
      expect(logged(refreshedTry)).toEqual(logged(loggedTry));
      expect(loggedTry).toEqual(
        expect.objectContaining({ kind: "rope", accuracy: 67 }),
      );
    });

    it("#403: a missed warm-up then a 100% refresher goes to the day's step and stays there on reload", async () => {
      const first = renderSession(longWarmup());
      await check(LONG_PAIR);
      await clickButton(LINK);
      await runRefresher(LONG_WARMUP);
      expect(screen.getByText(/^100% correct/)).toBeInTheDocument();

      await clickButton(/Continue/);
      expect(header("Read")).toBeInTheDocument();
      expect(screen.queryByText("Try this part again")).toBeNull();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      // Only the logged miss is saved; the refresher adds nothing.
      expectOnlyLoggedTries(1);
      expect(recordAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "rope", accuracy: 67 }),
      );

      // A reload runs no unmount cleanup: the marker stays, from an older
      // page load.
      const marker = JSON.parse(
        sessionStorage.getItem(PASSAGE_STEP_IN_PROGRESS_KEY) ?? "null",
      ) as { packId: string } | null;
      expect(marker).not.toBeNull();
      first.unmount();
      sessionStorage.setItem(
        PASSAGE_STEP_IN_PROGRESS_KEY,
        JSON.stringify({ ...marker, origin: performance.timeOrigin - 1 }),
      );
      renderSession(longWarmup());

      expect(header("Read")).toBeInTheDocument();
      expect(screen.queryByText(WARMUP_PROMPT_COPY)).toBeNull();
      expectOnlyLoggedTries(1);
    });

    it("#403: a missed warm-up then an under-100% refresher still goes to Fix a tricky spot", async () => {
      renderSession(longWarmup());
      await check(LONG_PAIR);
      await clickButton(LINK);
      await runRefresher(LONG_WARMUP, allButLast(LONG_WARMUP));
      expect(screen.getByText(/^9\d% correct/)).toBeInTheDocument();

      await clickButton(/Continue/);
      expect(header("Fix a tricky spot")).toBeInTheDocument();
      expect(screen.getByText("Try this part again")).toBeInTheDocument();
      expectOnlyLoggedTries(1);
    });

    it("R37: offers the section recital a link and an under-85% offer over that section's verses", async () => {
      renderSession(sectionView());
      await check(LONG[1] ?? "", "Your verse");
      await clickButton(/Continue/);
      await clickButton(SECTION_RECITE_LABEL);
      expect(await screen.findByText("This section")).toBeInTheDocument();
      expect(
        screen.getByText("Recite this section from memory"),
      ).toBeInTheDocument();
      await clickButton(LINK);
      await expectFreshStep(STEP_ONE);
      expect(hintText()).toMatch(/^b__ b__ .* c__/);
      expect(hintText()).not.toMatch(/d__/);
    });

    it("R37: a section recital at 84% gets the offer, at 85% none, and the refresher keeps its next step", async () => {
      async function reciteSection(percent: number) {
        const run = renderSession(sectionView());
        await check(LONG[1] ?? "", "Your verse");
        await clickButton(/Continue/);
        await clickButton(SECTION_RECITE_LABEL);
        await check(typedAt(LONG_PAIR, percent));
        return run;
      }

      const atPass = await reciteSection(85);
      expect(queryLink()).toBeNull();
      atPass.unmount();
      clearSaves();

      const control = await reciteSection(84);
      expect(screen.getByRole("button", { name: LINK })).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );
      await clickButton(/Continue/);
      // Fix a tricky spot picks its first letters afresh on each miss.
      const screenText = () =>
        (document.body.textContent ?? "").replace(/\b[a-z](?=_)/g, "_");
      const nextScreen = screenText();
      expectOnlyLoggedTries(2);
      control.unmount();
      clearSaves();

      await reciteSection(84);
      await clickButton(LINK);
      await runRefresher(LONG_PAIR);
      await clickButton(/Continue/);
      expect(screenText()).toBe(nextScreen);
      expectOnlyLoggedTries(2);
    });

    it("every-word First letters at 84% reads Try again and at 85% Continue; From memory has no hints", async () => {
      renderSession(
        warmup(["solid", "solid"], [...LONG.slice(0, 2), VERSE_THREE]),
      );
      await clickButton(LINK);
      await expectFreshStep(STEP_ONE);
      // 85% overall, but verse 2 alone is under 85%: Continue only.
      await check(typedAt(LONG_PAIR, 85));
      expect(screen.queryByText(PRACTICE_ONLY)).toBeNull();
      expect(
        screen.getByText("Refresh · First letters · 1 of 3"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      expect(hintText()).toBe(`${longBlank(LONG[0])} ${longEvery(LONG[1])}`);
      await check(typedAt(LONG_PAIR, 84));
      await clickButton(/Try again/);
      await expectFreshStep("Refresh · First letters · 2 of 3");
      await check(typedAt(LONG_PAIR, 85));
      await clickButton(/Continue/);
      await expectFreshStep("Refresh · From memory · 3 of 3");
      expect(
        screen.getByText("Now try it without the hints."),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Hint")).toBeNull();
      expect(queryLink()).toBeNull();
      // A From memory miss is still practice only, with no other offer.
      await check(typedAt(LONG_PAIR, 30));
      expect(screen.getByText(PRACTICE_ONLY)).toBeInTheDocument();
      expect(queryLink()).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Try another refresher" }),
      ).toBeNull();
      expectOnlyLoggedTries(0);
    });

    it("Back during either step changes nothing", async () => {
      const onExit = vi.fn();
      const first = renderSession(warmup(["solid", "solid"]), onExit);
      await clickButton(LINK);
      await expectFreshStep(STEP_ONE);
      await clickButton("Back to Memory");
      expect(onExit).toHaveBeenCalledTimes(1);
      expectOnlyLoggedTries(0);
      first.unmount();

      renderSession(warmup(["solid", "solid"]), onExit);
      await check(PASSAGE_ONE);
      await clickButton(LINK);
      await check(WARMUP);
      await clickButton(/Continue/);
      await expectFreshStep(STEP_TWO);
      await clickButton("Back to Memory");
      expect(onExit).toHaveBeenCalledTimes(2);
      expectOnlyLoggedTries(1);
    });

    it("R31: the new verse shows no link and no offer at any step", async () => {
      serveChapter([PASSAGE_ONE, PASSAGE_TWO, VERSE_THREE]);
      resumeMidStep();
      renderSession(practicedDueView());
      expect(
        await screen.findByText("Type what you remember"),
      ).toBeInTheDocument();
      expect(queryLink()).toBeNull();
      await check("The", "Your verse");
      expect(queryLink()).toBeNull();
    });

    it("R31: a new verse typed from memory shows no link", async () => {
      serveChapter([PASSAGE_ONE]);
      resumeMidStep();
      renderSession(
        passageView([piece(0, "learning", { learnStage: 3 })], {
          lastSessionAt: getSessionNow() - 60_000,
        }),
      );
      expect(
        await screen.findByText(/^No hint text\. Type the verse/),
      ).toBeInTheDocument();
      expect(queryLink()).toBeNull();
    });

    it("Fix a tricky spot shows no link and no offer", async () => {
      renderSession(warmup(["solid", "solid"]));
      await check(PASSAGE_ONE);
      await clickButton(/Continue/);
      expect(header("Fix a tricky spot")).toBeInTheDocument();
      expect(queryLink()).toBeNull();
      await check("He", "Missing words");
      expect(queryLink()).toBeNull();
    });

    describe("Fix a tricky spot blanks only the missed spots (#396)", () => {
      const WORDS = LONG_WARMUP.split(" ");
      /** The warm-up with window words `[from, to)` left out: a miss. */
      const leaveOut = (from: number, to: number) =>
        WORDS.filter((_, index) => index < from || index >= to).join(" ");
      /** Verse 2's words 10–29 left out, so 44–69 are blanked. */
      const SPOT = WORDS.slice(44, 70).join(" ");

      /** Verses 1–2 learned and verse 3 locked until tomorrow: no new verse. */
      function noNextVerseWarmup(): PassageView {
        serveChapter(LONG.slice(0, 3));
        const now = getSessionNow();
        const view = passageView(
          [
            piece(0, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
            piece(1, "solid", { learnStage: 3, dueAt: now + DAY_MS }),
            piece(2, "attached", { learnStage: 2, dueAt: now + DAY_MS }),
          ],
          { lastSessionAt: now - 60_000 },
        );
        recordAttempt.mockResolvedValue(view);
        return view;
      }

      async function missWarmup() {
        await check(leaveOut(50, 70));
        expect(screen.getByText(/83% correct/)).toBeInTheDocument();
        await clickButton(/Continue/);
        expect(header("Fix a tricky spot")).toBeInTheDocument();
      }

      function banner() {
        return screen
          .getAllByRole("status")
          .find((node) => /% correct/.test(node.textContent ?? ""));
      }

      it("F1: keeps the card and the missed window, blanking only the spot and its lead-in", async () => {
        renderSession(longWarmup());
        expect(
          await screen.findByLabelText("Your recited passage"),
        ).toHaveAttribute("placeholder", "Type the passage from memory");
        expect(screen.getByText(WARMUP_PROMPT_COPY)).toBeInTheDocument();
        await missWarmup();
        expect(screen.getByText("Psalm 23:1–3")).toBeInTheDocument();
        expect(screen.queryByLabelText("Your recited passage")).toBeNull();
        expect(screen.getByLabelText("Missing words")).toHaveAttribute(
          "placeholder",
          "Type the missing words",
        );
        expect(screen.getByText("Try this part again")).toBeInTheDocument();
        expect(
          screen.getByText("Fill in the blanks from memory."),
        ).toBeInTheDocument();
        expect(screen.queryByText("Type this part from memory")).toBeNull();
        expect(screen.queryByLabelText("Starting hint")).toBeNull();
        expect(screen.queryByLabelText("Pick up after")).toBeNull();
        expect(queryLink()).toBeNull();

        const hint = hintText();
        expect(hint.startsWith(`${WORDS.slice(0, 44).join(" ")} `)).toBe(true);
        expect(hint.endsWith(` ${WORDS.slice(70).join(" ")}`)).toBe(true);
        // 26 blanks, and Math.round(26 × 25%) = 7 of them show a letter.
        expect(hint.match(/[a-z]__/g)).toHaveLength(7);
        expect(hint.match(/___/g)).toHaveLength(19);
        await waitFor(() =>
          expect(screen.getByLabelText("Missing words")).toHaveFocus(),
        );
      });

      it("F4: scores only the blanked words; a pass moves on to the next verse", async () => {
        renderSession(longWarmup());
        await missWarmup();
        const hint = hintText();
        await check(SPOT, "Missing words");
        expect(banner()).toHaveTextContent("Nice, now on to verse 4.");
        expect(banner()).toHaveTextContent("100% correct");
        expect(screen.queryByText(/you need 85% to pass/)).toBeNull();
        expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
        await waitFor(() =>
          expect(
            screen.getByRole("button", { name: /Continue/ }),
          ).toHaveFocus(),
        );
        // Only recorded, as a repair.
        expect(recordAttempt).toHaveBeenCalledTimes(2);
        expect(recordAttempt.mock.calls[1]?.[0]).toMatchObject({
          kind: "repair",
          accuracy: 100,
        });
        await clickButton(/Continue/);
        expect(await screen.findByText("Psalm 23:4")).toBeInTheDocument();
        expect(screen.queryByText(hint)).toBeNull();
      });

      it("F5: a second miss shows the answer and still moves on", async () => {
        renderSession(longWarmup());
        await missWarmup();
        await check("nope", "Missing words");
        expect(banner()?.querySelector("p")?.textContent).toBe(
          "You still need some work on that one, but let's move on to verse 4",
        );
        expect(screen.getByText("How you did")).toBeInTheDocument();
        expect(screen.queryByText(/you need 85% to pass/)).toBeNull();
        expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
        expect(recordAttempt.mock.calls[1]?.[0]).toMatchObject({
          kind: "repair",
        });
        await clickButton(/Continue/);
        expect(await screen.findByText("Psalm 23:4")).toBeInTheDocument();
        expect(screen.queryByText("Try this part again")).toBeNull();
        expect(recordAttempt).toHaveBeenCalledTimes(2);
      });

      it.each([
        ["passes", () => SPOT, "Nice."],
        ["misses", () => "nope", "You still need some work on that one."],
      ])(
        "F10/F11: with no next new verse, a try that %s says so plainly",
        async (_, typed, line) => {
          renderSession(noNextVerseWarmup());
          // Verse 3 is the window's last 40 words; leave out 20 of them.
          await check(
            WORDS.filter((_, index) => index < 90 || index >= 110).join(" "),
          );
          await clickButton(/Continue/);
          expect(header("Fix a tricky spot")).toBeInTheDocument();
          await check(
            typed() === SPOT ? WORDS.slice(84, 110).join(" ") : typed(),
            "Missing words",
          );
          expect(banner()?.querySelector("p")?.textContent).toBe(line);
          await clickButton(/Continue/);
          expect(screen.queryByText("Try this part again")).toBeNull();
        },
      );

      it("skips the quick fix when the miss has nothing to blank", async () => {
        renderSession(longWarmup());
        // An extra word after every word: 50%, a miss, but none was missed.
        await check(WORDS.map((word) => `${word} so`).join(" "));
        expect(screen.getByText(/50% correct/)).toBeInTheDocument();
        await clickButton(/Continue/);
        expect(await screen.findByText("Psalm 23:4")).toBeInTheDocument();
        expect(screen.queryByText("Try this part again")).toBeNull();
        expectOnlyLoggedTries(1);
      });

      it("F7/F8: a missed section recital uses the same quick fix", async () => {
        renderSession(sectionView());
        await check(LONG[1] ?? "", "Your verse");
        await clickButton(/Continue/);
        await clickButton(SECTION_RECITE_LABEL);
        const pair = LONG_PAIR.split(" ");
        await check(
          pair.filter((_, index) => index < 30 || index >= 50).join(" "),
        );
        await clickButton(/Continue/);
        expect(header("Fix a tricky spot")).toBeInTheDocument();
        expect(screen.getByText("Psalm 23:1–2")).toBeInTheDocument();
        expect(hintText().startsWith(pair.slice(0, 24).join(" "))).toBe(true);
        await check(pair.slice(24, 50).join(" "), "Missing words");
        expect(banner()).toHaveTextContent("Nice, now on to verse 3.");
      });

      it("F9: a missed Connect uses the same quick fix, with no next verse", async () => {
        renderSession(connectView());
        await check(LONG[0] ?? "", "Your verse");
        await clickButton(/Continue/);
        await clickButton(CONNECT_RECITE_LABEL);
        await check(typedAt(LONG_PAIR, 30));
        await clickButton(/Continue/);
        expect(header("Fix a tricky spot")).toBeInTheDocument();
        expect(screen.getByText("Psalm 23:1–2")).toBeInTheDocument();
        await check("nope", "Missing words");
        expect(banner()?.querySelector("p")?.textContent).toBe(
          "You still need some work on that one.",
        );
        await clickButton(/Continue/);
        expect(screen.queryByText("Try this part again")).toBeNull();
      });
    });

    it("R38: the Connect verses recital shows no link, and no offer at 30% or 84%", async () => {
      for (const percent of [30, 84]) {
        const run = renderSession(connectView());
        await check(LONG[0] ?? "", "Your verse");
        await clickButton(/Continue/);
        await clickButton(CONNECT_RECITE_LABEL);
        expect(await screen.findByText("Together")).toBeInTheDocument();
        expect(queryLink()).toBeNull();
        await check(typedAt(LONG_PAIR, percent));
        expect(
          screen.getByText(new RegExp(`^${percent}% correct`)),
        ).toBeInTheDocument();
        expect(queryLink()).toBeNull();
        run.unmount();
        clearSaves();
      }
    });

    it("shows no link while loading or on a text error, then once Retry loads it", async () => {
      let resolve: (value: ChapterResults) => void = () => {};
      const view = warmup(["solid", "solid"]);
      fetchChapters.mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      );
      const loading = renderSession(view);
      expect(queryLink()).toBeNull();
      expect(
        screen.getByRole("button", { name: /Check answer/ }),
      ).toBeDisabled();
      resolve(chapter([PASSAGE_ONE, PASSAGE_TWO, VERSE_THREE]));
      expect(
        await screen.findByRole("button", { name: LINK }),
      ).toBeInTheDocument();
      loading.unmount();
      // Drop the text the first render cached, so this one fetches again.
      sessionStorage.clear();

      fetchChapters.mockRejectedValueOnce(new Error("offline"));
      renderSession(view);
      expect(
        await screen.findByText("Couldn't load verse text."),
      ).toBeInTheDocument();
      expect(queryLink()).toBeNull();
      serveChapter([PASSAGE_ONE, PASSAGE_TWO, VERSE_THREE]);
      await clickButton("Retry");
      expect(
        await screen.findByRole("button", { name: LINK }),
      ).toBeInTheDocument();
    });

    it("R37: the Psalm 112 preview fixture reaches Recite this section and its refresher by the tester's steps", async () => {
      const [pack] = testerSectionRecitalPacks(getSessionNow(), undefined);
      const pieces = pack.passage!.pieces;
      const section = pieces.filter((item) => item.sectionIndex === 0);
      const due = section.at(-1)!;
      const text = (verse: number) => `Psalm verse ${LETTERS[verse]} words`;
      const versesOf = (item: PassagePiece) =>
        Array.from(
          { length: item.endVerse - item.startVerse + 1 },
          (_, offset) => text(item.startVerse + offset),
        ).join(" ");
      fetchChapters.mockResolvedValue([
        {
          chapter: 112,
          data: {
            ...psalm23,
            canonical: "Psalm 112",
            verses: pieces
              .flatMap((item) =>
                Array.from(
                  { length: item.endVerse - item.startVerse + 1 },
                  (_, offset) => item.startVerse + offset,
                ),
              )
              .map((number) => ({ number, text: text(number) })),
          },
        },
      ]);
      // The server marks the due piece solid on that pass.
      recordAttempt.mockResolvedValue(
        passageView(
          pieces.map((item) =>
            item.index === due.index
              ? { ...item, attachment: "solid" as const }
              : item,
          ),
        ),
      );
      render(
        <TooltipProvider delayDuration={0}>
          <PassageSession
            packId={PACK_ID}
            view={passageView(pieces, {
              lastSessionAt: getSessionNow() - 60_000,
            })}
            packName="Psalm 112"
            onExit={() => {}}
          />
        </TooltipProvider>,
      );

      // Skip warm-up, type the due verse from memory, Check answer, Continue.
      await clickButton(WARMUP_SKIP_LABEL);
      await check(versesOf(due), "Your verse");
      await clickButton(/Continue/);
      // Section complete → Recite this section, with the link before a try.
      expect(await screen.findByText("Section complete")).toBeInTheDocument();
      await clickButton(SECTION_RECITE_LABEL);
      expect(await screen.findByText("This section")).toBeInTheDocument();
      await clickButton(LINK);
      await expectFreshStep(STEP_ONE);
      // Each verse of the section gets its own half.
      expect(hintText()).toBe(
        section
          .flatMap((item) =>
            Array.from(
              { length: item.endVerse - item.startVerse + 1 },
              (_, offset) => longHalf(text(item.startVerse + offset)),
            ),
          )
          .join(" "),
      );
    });

    describe("warm-up start and skip controls", () => {
      const SIX = [
        PASSAGE_ONE,
        PASSAGE_TWO,
        VERSE_THREE,
        "Even though I walk through the valley.",
        "You prepare a table before me.",
        "Surely goodness and mercy shall follow me.",
      ];
      // The default warm-up is verses 3–5, inside a section that starts at
      // verse 2, so all three controls show.
      const RANGE = SIX.slice(2, 5).join(" ");
      const CONTROLS = [
        "From the start of this section",
        "From the beginning of the passage",
        WARMUP_SKIP_LABEL,
      ];

      function allControlsWarmup(): PassageView {
        serveChapter(SIX);
        const now = getSessionNow();
        const solid = (index: number) =>
          piece(index, "solid", {
            learnStage: 3,
            dueAt: now + DAY_MS,
            sectionIndex: index === 0 ? 0 : 1,
          });
        const view = passageView(
          [
            solid(0),
            solid(1),
            solid(2),
            solid(3),
            solid(4),
            piece(5, "learning", { sectionIndex: 1, dueAt: now }),
          ],
          { lastSessionAt: now - 60_000 },
        );
        recordAttempt.mockResolvedValue(view);
        return view;
      }

      function expectControls(shown: boolean) {
        for (const name of CONTROLS) {
          const control = screen.queryByRole("button", { name });
          if (shown) expect(control).toBeInTheDocument();
          else expect(control).toBeNull();
        }
        // The session's Back stays available throughout.
        expect(
          screen.getByRole("button", { name: "Back to Memory" }),
        ).toBeEnabled();
      }

      it("hides all three during step 1, step 2 and the step-2 result, and restores them on the untried warm-up", async () => {
        renderSession(allControlsWarmup());
        await screen.findByRole("button", { name: LINK });
        expectControls(true);

        await clickButton(LINK);
        await expectFreshStep(STEP_ONE);
        expectControls(false);
        await check(RANGE);
        expectControls(false);
        await clickButton(/Continue/);
        await expectFreshStep(STEP_TWO);
        expectControls(false);
        await check(allButLast(RANGE));
        expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
        expectControls(false);

        await clickButton(/Continue/);
        expect(header("Warm up")).toBeInTheDocument();
        await waitFor(() => expect(answerBox()).toHaveFocus());
        expectControls(true);
        expectOnlyLoggedTries(0);
      });

      it("keeps them hidden through a post-miss refresher and does not restore them after it", async () => {
        renderSession(allControlsWarmup());
        await check(SIX[2] ?? "");
        expectControls(false);

        await clickButton(LINK);
        await expectFreshStep(STEP_ONE);
        expectControls(false);
        await check(RANGE);
        await clickButton(/Continue/);
        await expectFreshStep(STEP_TWO);
        expectControls(false);
        await check(allButLast(RANGE));
        expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
        expectControls(false);

        // The logged try's normal next screen, with no warm-up controls.
        await clickButton(/Continue/);
        expect(header("Fix a tricky spot")).toBeInTheDocument();
        expectControls(false);
        expectOnlyLoggedTries(1);
      });
    });

    it("opens once on a double activation and runs by keyboard alone", async () => {
      const user = userEvent.setup();
      renderSession(warmup(["solid", "solid"]));
      await user.dblClick(await screen.findByRole("button", { name: LINK }));
      await expectFreshStep(STEP_ONE);
      expect(screen.getAllByText(STEP_ONE)).toHaveLength(1);

      // Shift+Enter adds a line; Enter checks.
      await user.keyboard("The{Shift>}{Enter}{/Shift}Lord");
      expect(answerBox()).toHaveValue("The\nLord");
      expect(screen.queryByText(/% correct/)).toBeNull();
      await user.clear(answerBox());
      await user.paste(WARMUP);
      await user.keyboard("{Enter}");
      await screen.findByText(/% correct/);
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );
      await user.keyboard("{Enter}");
      await expectFreshStep(STEP_TWO);
      await user.paste(allButLast(WARMUP));
      await user.keyboard("{Enter}");
      expect(await screen.findByText(PRACTICE_ONLY)).toBeInTheDocument();
      await waitFor(() =>
        expect(screen.getByRole("button", { name: /Continue/ })).toHaveFocus(),
      );
      await user.keyboard("{Enter}");
      expect(header("Warm up")).toBeInTheDocument();
      await waitFor(() => expect(answerBox()).toHaveFocus());
      expectOnlyLoggedTries(0);
    });
  });
});
