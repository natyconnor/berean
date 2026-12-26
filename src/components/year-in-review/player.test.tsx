import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STRENGTH_EXIT_MS } from "@/lib/year-in-review/learn-grid";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { YearInReviewPlayer } from "./player";

const input = buildSampleInput("full", 2026);
/** Before Bible text loads: cards that quote it aren't in the deck yet. */
const withoutText = buildYearInReview({ ...input, texts: new Map() });
const withText = buildYearInReview(input);
const NOTICE = "Scripture quotations are from the ESV® Bible.";
const onClose = vi.fn();

const shownCard = () =>
  document.querySelector(".card")?.getAttribute("data-card");

function play(
  model: typeof withText,
  extra?: { initialCard?: string; sampleSwitcher?: ReactNode },
) {
  return render(
    <YearInReviewPlayer
      model={model}
      onClose={onClose}
      notice={NOTICE}
      {...extra}
    />,
  );
}

function goNext() {
  fireEvent.keyDown(document, { key: "ArrowRight" });
}

function goPrev() {
  fireEvent.keyDown(document, { key: "ArrowLeft" });
}

beforeEach(() => {
  onClose.mockReset();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

describe("YearInReviewPlayer chrome", () => {
  it("has a close button and no 1 of N nav", () => {
    play(withText);
    expect(
      screen.getByRole("button", { name: "Close Year in Review" }),
    ).toHaveAttribute("title", "Close");
    expect(
      screen.queryByRole("button", { name: "Next card" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Previous card" }),
    ).not.toBeInTheDocument();
    expect(document.querySelector(".nav")).toBeNull();
    expect(document.querySelector(".foot")).toBeNull();
    expect(document.querySelector(".frame")).not.toHaveClass("has-switcher");
  });

  it("calls onClose from the × and does not change slides", async () => {
    const user = userEvent.setup();
    play(withText);
    const card = shownCard();
    await user.click(
      screen.getByRole("button", { name: "Close Year in Review" }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(shownCard()).toBe(card);
  });

  it("renders a sample switcher slot outside the host", () => {
    play(withText, {
      sampleSwitcher: (
        <nav className="seg" aria-label="Sample profile">
          <a href="/year-in-review?sample=1">Everything</a>
        </nav>
      ),
    });
    const nav = screen.getByRole("navigation", { name: "Sample profile" });
    expect(nav.closest(".host")).toBeNull();
    expect(nav.closest(".frame")).toHaveClass("has-switcher");
  });
});

describe("YearInReviewPlayer deep links", () => {
  it("opens the time-to-learn card from ?card=strength", () => {
    expect(withText.cards.find((c) => c.id === "strength")?.shown).toBe(true);
    play(withText, { initialCard: "strength" });
    expect(shownCard()).toBe("strength");
    expect(
      screen.getByRole("heading", { name: "Average time to learn a verse" }),
    ).toBeInTheDocument();
  });

  it("opens a linked card once it joins the deck", () => {
    expect(withoutText.cards.find((c) => c.id === "page")?.shown).toBe(false);
    const { rerender } = play(withoutText, { initialCard: "page" });
    expect(shownCard()).toBe("open");
    rerender(
      <YearInReviewPlayer
        model={withText}
        initialCard="page"
        onClose={onClose}
        notice={NOTICE}
      />,
    );
    expect(shownCard()).toBe("page");
  });

  it("swaps off strength instantly when reduced motion is on", () => {
    play(withText, { initialCard: "strength" });
    expect(shownCard()).toBe("strength");
    goNext();
    expect(shownCard()).toBe("clock");
    expect(document.querySelector(".card.leaving")).toBeNull();
  });

  it("doesn't pull the person back once they've moved on", () => {
    const { rerender } = play(withoutText, { initialCard: "page" });
    goNext();
    const moved = shownCard();
    expect(moved).not.toBe("open");
    rerender(
      <YearInReviewPlayer
        model={withText}
        initialCard="page"
        onClose={onClose}
        notice={NOTICE}
      />,
    );
    expect(shownCard()).toBe(moved);
  });
});

describe("YearInReviewPlayer strength exit", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("holds strength for 380ms and ignores a second Next", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    play(withText, { initialCard: "strength" });
    expect(shownCard()).toBe("strength");
    goNext();
    expect(shownCard()).toBe("strength");
    expect(document.querySelector(".card.leaving")).not.toBeNull();
    goNext();
    act(() => {
      vi.advanceTimersByTime(STRENGTH_EXIT_MS - 1);
    });
    expect(shownCard()).toBe("strength");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(shownCard()).toBe("clock");
    expect(document.querySelector(".card.leaving")).toBeNull();
  });

  it("holds on Prev and still lands on the previous card", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    play(withText, { initialCard: "strength" });
    goPrev();
    expect(shownCard()).toBe("strength");
    expect(document.querySelector(".card.leaving")).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(STRENGTH_EXIT_MS);
    });
    expect(shownCard()).toBe("heart");
  });

  it("keeps other cards swapping instantly", () => {
    play(withText, { initialCard: "clock" });
    goNext();
    expect(shownCard()).not.toBe("clock");
    expect(document.querySelector(".card.leaving")).toBeNull();
  });
});
