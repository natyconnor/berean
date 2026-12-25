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

describe("share stubs", () => {
  it("keeps Replay on the last card and hides Share your year", () => {
    renderYearInReviewCard(
      EndCard,
      buildYearInReview(buildSampleInput("full", 2026)),
    );
    expect(screen.getByRole("button", { name: "Replay" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share your year" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Share" }),
    ).not.toBeInTheDocument();
  });

  it("does not put a Share button on the verse of the year", () => {
    renderYearInReviewCard(
      VerseCard,
      buildYearInReview(buildSampleInput("full", 2026)),
    );
    expect(
      screen.queryByRole("button", { name: "Share" }),
    ).not.toBeInTheDocument();
  });
});

describe("WordCard", () => {
  it("puts one pair of quote marks around a highlight that opens a quotation", () => {
    const model = buildYearInReview(buildSampleInput("full", 2026));
    if (!model.word) throw new Error("no word of the year");
    const examples = {
      ...model.word.examples,
      highlights: [
        { text: "“For God so loved the world", meta: "John 3:16" },
        { text: "“The LORD is my portion,”", meta: "Lamentations 3:24" },
      ],
    };
    renderYearInReviewCard(WordCard, {
      ...model,
      word: { ...model.word, examples },
    });
    const items = screen
      .getAllByRole("listitem")
      .map((li) => li.firstChild?.textContent);
    expect(items).toContain("“For God so loved the world”");
    expect(items).toContain("“The LORD is my portion,”");
    expect(items.some((t) => /““|””/.test(t ?? ""))).toBe(false);
  });
});
