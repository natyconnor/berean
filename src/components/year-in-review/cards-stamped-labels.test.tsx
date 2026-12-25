import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildYearInReview } from "@/lib/year-in-review/model";
import type {
  YearInReviewHighlight,
  YearInReviewInput,
  YearInReviewNote,
  YearInReviewTry,
} from "@/lib/year-in-review/types";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { ColorCard, PageCard, PoemCard } from "./cards-ink";
import { ClimbCard, HeartCard } from "./cards-memory";
import { HardCard, RhythmCard } from "./cards-practice";
import { HomeCard } from "./cards-where";
import type { CardProps } from "./stage-api";

/** Reference and date labels on the cards: one-chapter books, stamped days. */

const LA = "America/Los_Angeles";
const TOKYO = "Asia/Tokyo";
/** Nov 30, 11:30 p.m. in Los Angeles; already Dec 1 in Tokyo. */
const NOV_30_LA = Date.parse("2026-12-01T07:30:00.000Z");
const stamp = { localDate: "2026-11-30", timeZone: LA };

const JUDE_24 = { book: "Jude", chapter: 1, startVerse: 24, endVerse: 24 };
const JUDE_TEXT = "Now to him who is able to keep you from stumbling";

/** Everything on Jude 24, stamped Nov 30 in Los Angeles, viewed from Tokyo. */
function judeYear(over: Partial<YearInReviewInput> = {}) {
  const notes = ["a", "b", "c"].map((id): YearInReviewNote => ({
    id,
    createdAt: NOV_30_LA,
    updatedAt: NOV_30_LA,
    text: "God is able to keep me from stumbling, and I am grateful that I do not have to hold on to him by my own strength alone.",
    refs: [JUDE_24],
    ...stamp,
  }));
  const highlights = [0, 7, 16].map((startOffset): YearInReviewHighlight => ({
    id: `h${startOffset}`,
    book: "Jude",
    chapter: 1,
    verse: 24,
    startOffset,
    endOffset: startOffset + 6,
    color: "yellow",
    createdAt: NOV_30_LA,
    ...stamp,
  }));
  const tries = Array.from({ length: 20 }, (): YearInReviewTry => ({
    t: NOV_30_LA,
    mode: "review",
    accuracy: 95,
    stage: 3,
    ...stamp,
  }));
  return buildYearInReview({
    year: 2026,
    timeZone: TOKYO,
    now: Date.UTC(2026, 11, 20),
    notes,
    links: [],
    highlights,
    hearts: [],
    memory: {
      verses: [
        {
          id: "v1",
          ref: JUDE_24,
          status: "reviewing",
          learnStage: 3,
          intervalDays: 7,
          lapses: 0,
          createdAt: Date.UTC(2026, 0, 2),
          tries,
        },
      ],
      passages: [],
    },
    texts: new Map(
      Array.from({ length: 24 }, (_, i) => [`Jude|1|${i + 1}`, JUDE_TEXT]),
    ),
    ...over,
  });
}

/** Text of the tip a card shows when the element `find` picks is hovered. */
function tipText(Card: ComponentType<CardProps>, find: () => Element | null) {
  const tip = vi.fn<(e: unknown, content: ReactNode) => void>();
  renderYearInReviewCard(Card, judeYear(), { tip });
  const el = find();
  if (!el) throw new Error("nothing to hover");
  fireEvent.mouseMove(el);
  return render(<>{tip.mock.lastCall?.[1]}</>).container.textContent;
}

/** Charts draw once they have a size, which jsdom never reports. */
function giveCardsASize() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
      }
      observe() {
        this.callback();
      }
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(500);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("one-chapter books", () => {
  it("leaves the chapter out of labels the model builds", () => {
    const model = judeYear();
    expect(model.noteOfYear[0]?.meta).toMatch(/^Your note on Jude 24 · /);
    expect(model.word?.examples.notes[0]?.meta).toBe("Jude 24");
    expect(model.word?.examples.highlights[0]?.meta).toBe("Jude 24");
  });

  it("names a whole-chapter note by the book alone", () => {
    const model = judeYear();
    const chapterRef = {
      book: "Jude",
      chapter: 1,
      startVerse: 1,
      endVerse: 25,
      scope: "chapter" as const,
    };
    const whole = judeYear({
      notes: [
        {
          id: "w",
          createdAt: NOV_30_LA,
          updatedAt: NOV_30_LA,
          text: "God is able to keep me from stumbling, and I am grateful that I do not have to hold on to him by my own strength alone.",
          refs: [chapterRef],
          ...stamp,
        },
      ],
    });
    expect(model.noteOfYear).not.toHaveLength(0);
    expect(whole.noteOfYear[0]?.meta).toMatch(/^Your note on Jude · /);
  });

  it("titles the home chapter and its rankings with the book", () => {
    renderYearInReviewCard(HomeCard, judeYear());
    expect(screen.queryByText("Jude 1")).not.toBeInTheDocument();
    // The title, the top chapter and the top book.
    expect(screen.getAllByText("Jude")).toHaveLength(3);
  });

  it("titles the most-highlighted page with the book", () => {
    renderYearInReviewCard(PageCard, judeYear());
    expect(
      screen.getByRole("heading", {
        name: "You highlighted Jude more than any other chapter",
      }),
    ).toBeInTheDocument();
  });
});

describe("card tips for items stamped in another zone", () => {
  it("dates a highlight by its stamp", () => {
    const mark = () => document.querySelector("mark");
    expect(tipText(PoemCard, mark)).toBe("Jude 24Highlighted Nov 30");
  });

  it("dates a highlight on the page by its stamp", () => {
    const mark = () => document.querySelector("mark");
    expect(tipText(PageCard, mark)).toBe("Jude 24Yellow · Highlighted Nov 30");
  });

  it("dates a color tile by its stamp", () => {
    const tile = () => document.querySelector(".stack i");
    expect(tipText(ColorCard, tile)).toMatch(/^Jude 24 · Nov 30/);
  });

  it("dates a memorized verse by its stamp", () => {
    const brick = () => document.querySelector(".wall i");
    expect(tipText(HeartCard, brick)).toMatch(/learned Nov 30$/);
  });

  it("counts the biggest month by stamp", () => {
    renderYearInReviewCard(ClimbCard, judeYear());
    expect(
      screen.getByText("November was your biggest month, with 1 new verse."),
    ).toBeInTheDocument();
  });

  it("dates the hardest verse's tries by their stamps", () => {
    giveCardsASize();
    const dot = () => document.querySelector("circle");
    expect(tipText(HardCard, dot)).toMatch(/^Try 1 · Nov 30/);
    expect(screen.getByText("Memorized Nov 30")).toBeInTheDocument();
  });

  it("doesn't mark a verse from an earlier year as memorized this year", () => {
    giveCardsASize();
    const model = judeYear({
      memory: {
        verses: [
          {
            id: "v1",
            ref: JUDE_24,
            status: "reviewing",
            learnStage: 3,
            intervalDays: 7,
            lapses: 3,
            createdAt: Date.UTC(2025, 0, 2),
            firstReviewBeforeYearAt: Date.UTC(2025, 5, 1),
            lastTryBeforeYearAt: Date.UTC(2025, 11, 1),
            // Three slips, the first of them on the year's first try.
            tries: [40, 95, 30, 95, 20, 95].map((accuracy, i) => ({
              t: Date.UTC(2026, 2, 1 + i),
              mode: "review",
              accuracy,
              stage: 3,
            })),
          },
        ],
        passages: [],
      },
    });
    expect(model.hardest?.slips).toBe(3);
    renderYearInReviewCard(HardCard, model);
    expect(screen.queryByText(/^Memorized \w+ \d+$/)).not.toBeInTheDocument();
    const fills = [...document.querySelectorAll("circle")].map((c) =>
      c.getAttribute("fill"),
    );
    expect(fills).toEqual([
      "var(--slip)",
      "var(--memo)",
      "var(--slip)",
      "var(--memo)",
      "var(--slip)",
      "var(--mast)",
    ]);
  });

  it("shows practice stamped later than today here", () => {
    // Nov 30, 4 p.m. in Honolulu is a day behind a Dec 1 stamp from Tokyo.
    const t = Date.parse("2026-12-01T02:00:00.000Z");
    const model = judeYear({
      timeZone: "Pacific/Honolulu",
      now: t,
      memory: {
        verses: [
          {
            id: "v1",
            ref: JUDE_24,
            status: "reviewing",
            learnStage: 3,
            intervalDays: 7,
            lapses: 0,
            createdAt: Date.UTC(2026, 0, 2),
            tries: [
              {
                t,
                mode: "review",
                accuracy: 95,
                stage: 3,
                localDate: "2026-12-01",
                timeZone: TOKYO,
              },
            ],
          },
        ],
        passages: [],
      },
    });
    renderYearInReviewCard(RhythmCard, model);
    expect(document.querySelectorAll(".cal i.l1")).toHaveLength(1);
  });
});
