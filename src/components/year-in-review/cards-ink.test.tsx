import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildSampleInput } from "@/lib/year-in-review/fixture";
import { buildYearInReview } from "@/lib/year-in-review/model";
import { renderYearInReviewCard } from "@/test/render-year-in-review-card";
import { PageCard } from "./cards-ink";

describe("PageCard", () => {
  it("keeps the sheet and Retry when the chapter failed to load", () => {
    const retry = vi.fn();
    const model = buildYearInReview({
      ...buildSampleInput("full", 2026),
      texts: new Map(),
    });
    renderYearInReviewCard(PageCard, model, {
      chapterLoad: () => "failed",
      retryChapter: retry,
    });
    expect(
      screen.getByRole("heading", {
        name: /You highlighted Psalm 23 more than any other chapter/,
      }),
    ).toBeInTheDocument();
    expect(document.querySelector(".sheet h3")).toHaveTextContent("Psalm 23");
    expect(screen.getByText("Couldn't load this chapter.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  });

  it("dims Retry while a retry is in flight and ignores a second press", async () => {
    const retry = vi.fn();
    const model = buildYearInReview({
      ...buildSampleInput("full", 2026),
      texts: new Map(),
    });
    const user = userEvent.setup();
    renderYearInReviewCard(PageCard, model, {
      chapterLoad: () => "retrying",
      retryChapter: retry,
    });
    const button = screen.getByRole("button", { name: "Retry" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(retry).not.toHaveBeenCalled();
  });
});
