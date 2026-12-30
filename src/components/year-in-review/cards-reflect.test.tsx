import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { convexMock, LOADING } from "@/test/convex-mock";
import { signedInUser } from "@/test/fixtures";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { api } from "../../../convex/_generated/api";
import {
  CompassCard,
  EndCard,
  LetterCard,
  ReciteCard,
  VerseCard,
  WordCard,
} from "./cards-reflect";

vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const WHY = "One you know by heart";

/** Small counts, with the verse of the year (Romans 8:28) not memorized. */
function verseOfYearNotMemorized() {
  const input = buildSampleInput("reduced", 2026);
  const verses = input.memory.verses.filter(
    (v) =>
      !(
        v.ref.book === "Romans" &&
        v.ref.chapter === 8 &&
        v.ref.startVerse <= 28 &&
        v.ref.endVerse >= 28
      ),
  );
  return buildYearInReview({ ...input, memory: { ...input.memory, verses } });
}

describe("VerseCard", () => {
  it("keeps the reference and chips when the verse failed to load", () => {
    const model = buildYearInReview({
      ...buildSampleInput("full", 2026),
      texts: new Map(),
    });
    renderYearInReviewCard(VerseCard, model, {
      chapterLoad: () => "failed",
    });
    expect(screen.getByText("Your verse of the year")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load this verse.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    expect(screen.getByText("Romans 8:28")).toBeInTheDocument();
  });
});

describe("ReciteCard", () => {
  it("says why when it asks for a verse other than the verse of the year", () => {
    const model = verseOfYearNotMemorized();
    expect(model.verse?.label).toBe("Romans 8:28");
    renderYearInReviewCard(ReciteCard, model);
    expect(screen.getByText(WHY)).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Can you still say Romans 12:1?",
    );
  });

  it("adds no line when it asks for the verse of the year", () => {
    renderYearInReviewCard(
      ReciteCard,
      buildYearInReview(buildSampleInput("reduced", 2026)),
    );
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Can you still say Romans 8:28?",
    );
    expect(screen.queryByText(WHY)).not.toBeInTheDocument();
  });

  it("keeps the heading while the verse loads", () => {
    const model = verseOfYearNotMemorized();
    const recite = model.recite;
    if (!recite) throw new Error("no Recite slide");
    renderYearInReviewCard(
      ReciteCard,
      {
        ...model,
        recite: { ...recite, text: null },
      },
      { chapterLoad: () => "loading" },
    );
    expect(screen.getByRole("heading")).toHaveTextContent(
      "Can you still say Romans 12:1?",
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retry" }),
    ).not.toBeInTheDocument();
  });
});

describe("CompassCard", () => {
  const sample = buildSampleInput("full", 2026);
  const day = (month: number, date: number) => Date.UTC(2026, month, date, 12);
  const days = (month: number, count: number) =>
    Array.from({ length: count }, (_, i) => day(month, i + 1));

  /** A year with one note or one Memory try on each of the given days. */
  function yearWith(writing: number[], memory: number[]) {
    const note = sample.notes[0];
    const verse = sample.memory.verses[0];
    if (!note || !verse) throw new Error("the sample year is empty");
    return buildYearInReview({
      ...sample,
      timeZone: "UTC",
      notes: writing.map((t, i) => ({
        ...note,
        id: `n${i}`,
        createdAt: t,
        updatedAt: t,
      })),
      highlights: [],
      links: [],
      memory: {
        verses: [
          {
            ...verse,
            tries: memory.map((t) => ({
              t,
              mode: "review",
              accuracy: 95,
              stage: 3,
            })),
          },
        ],
        passages: [],
      },
    });
  }

  it.each([
    {
      // March alone is 3 to 1, but over the year it's 8 days against 11.
      name: "writing, even when a small month was mostly Memory",
      writing: [...days(2, 1), ...days(3, 10)],
      memory: [...days(2, 3), ...days(3, 5)],
      story: "You spent more days writing than on Memory.",
    },
    {
      name: "Memory, counting days in months without notes",
      writing: days(2, 4),
      memory: days(4, 9),
      story: "You spent more days on Memory than on writing.",
    },
  ])("says the year had more $name", ({ writing, memory, story }) => {
    renderYearInReviewCard(CompassCard, yearWith(writing, memory));
    expect(screen.getByText(story, { exact: false })).toBeInTheDocument();
  });

  it("doesn't pick one when the days are even", () => {
    renderYearInReviewCard(CompassCard, yearWith(days(2, 4), days(2, 4)));
    expect(screen.queryByText(/You spent more days/)).not.toBeInTheDocument();
  });
});

describe("LetterCard", () => {
  const model = buildYearInReview(buildSampleInput("full", 2026));
  const letter = () => screen.getByRole("textbox");
  const openAs = (id: string | undefined, sample = false) => {
    cleanup();
    convexMock
      .query(api.users.getMe)
      .mockReturnValue(id ? signedInUser(id) : LOADING);
    renderYearInReviewCard(LetterCard, model, { sample });
  };
  const write = async (text: string) => {
    const user = userEvent.setup();
    await user.type(letter(), text);
    await user.click(screen.getByRole("button", { name: "Save" }));
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it.each([false, true])(
    "keeps a letter to the account that wrote it (sample: %s)",
    async (sample) => {
      openAs("user-a", sample);
      await write("Grace, again.");
      expect(screen.getByText("Saved in this browser.")).toBeInTheDocument();
      openAs("user-b", sample);
      expect(letter()).toHaveValue("");
      openAs("user-a", sample);
      expect(letter()).toHaveValue("Grace, again.");
    },
  );

  it("doesn't show a letter saved before keys had an account, or delete it", () => {
    const oldKey = "berean:year-in-review-letter-2026";
    localStorage.setItem(oldKey, "Someone's letter");
    openAs("user-b");
    expect(letter()).toHaveValue("");
    expect(localStorage.getItem(oldKey)).toBe("Someone's letter");
  });

  it("waits for the account before taking any writing", () => {
    openAs(undefined);
    expect(letter()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("says so when the browser didn't keep the letter", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    openAs("user-a");
    await write("Grace, again.");
    expect(
      screen.queryByText("Saved in this browser."),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/couldn’t save your letter/)).toBeInTheDocument();
    expect(letter()).toHaveValue("Grace, again.");
  });
});

describe("EndCard", () => {
  it("offers Replay on the last card", () => {
    renderYearInReviewCard(
      EndCard,
      buildYearInReview(buildSampleInput("full", 2026)),
    );
    expect(screen.getByRole("button", { name: "Replay" })).toBeInTheDocument();
    expect(document.querySelector(".esv-notice")).toBeNull();
  });

  it("centers the ESV line under Replay when the stage passes a notice", () => {
    const notice =
      "Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®).";
    renderYearInReviewCard(
      EndCard,
      buildYearInReview(buildSampleInput("full", 2026)),
      { notice },
    );
    const line = document.querySelector(".esv-notice");
    expect(line).toHaveTextContent(notice);
    expect(line?.tagName).toBe("P");
  });
});

describe("WordCard", () => {
  it("puts one pair of quote marks around a note that opens a quotation", () => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    if (!model.word) throw new Error("no word of the year");
    renderYearInReviewCard(WordCard, {
      ...model,
      word: {
        ...model.word,
        examples: [
          { text: "“For God so loved the world", meta: "John 3:16" },
          { text: "“The LORD is my portion,”", meta: "Lamentations 3:24" },
        ],
      },
    });
    expect(screen.getByText(/It came up in/)).toBeInTheDocument();
    const items = screen
      .getAllByRole("listitem")
      .map((li) => li.firstChild?.textContent);
    expect(items).toContain("“For God so loved the world”");
    expect(items).toContain("“The LORD is my portion,”");
    expect(items.some((t) => /““|””/.test(t ?? ""))).toBe(false);
  });
});
