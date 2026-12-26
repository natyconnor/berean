import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCachedEsvQuery } from "@/hooks/use-cached-esv-query";
import { convexMock } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";
import { api } from "../../../convex/_generated/api";
import { ChapterPager } from "./chapter-pager";

const { navigateActiveTab } = vi.hoisted(() => ({
  navigateActiveTab: vi.fn(),
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("@/lib/use-tabs", () => ({ useTabs: () => ({ navigateActiveTab }) }));

const getPassage = convexMock.action(api.esv.getPassage);
const fetchedChapters = () => getPassage.mock.calls.map(([args]) => args.query);

/** A reader on John that opens the next chapter when the pager asks to. */
function Reader({ startChapter }: { startChapter: number }) {
  const [chapter, setChapter] = useState(startChapter);
  navigateActiveTab.mockImplementation(() => setChapter((c) => c + 1));
  const { data } = useCachedEsvQuery(`John ${chapter}`);
  return (
    <>
      <p>{data ? data.canonical : "Loading"}</p>
      <ChapterPager book="John" chapter={chapter} />
    </>
  );
}

describe("ChapterPager prefetching", () => {
  beforeEach(() => {
    sessionStorage.clear();
    navigateActiveTab.mockReset();
    getPassage.mockImplementation(({ query }) =>
      Promise.resolve(esvChapter(query, ["text"])),
    );
  });

  it("fetches nothing until a button is pointed at, then only that chapter", async () => {
    const user = userEvent.setup();
    render(<ChapterPager book="John" chapter={3} />);
    expect(getPassage).not.toHaveBeenCalled();

    await user.hover(screen.getByRole("button", { name: "John 4" }));
    await user.unhover(screen.getByRole("button", { name: "John 4" }));
    await user.hover(screen.getByRole("button", { name: "John 4" }));

    expect(fetchedChapters()).toEqual(["John 4"]);
  });

  it("fetches when a button gets keyboard focus", async () => {
    const user = userEvent.setup();
    render(<ChapterPager book="John" chapter={3} />);

    await user.tab();

    expect(screen.getByRole("button", { name: "John 2" })).toHaveFocus();
    expect(fetchedChapters()).toEqual(["John 2"]);
  });

  it("stays a chapter ahead while the pointer rests on next", async () => {
    const user = userEvent.setup();
    render(<Reader startChapter={3} />);
    await screen.findByText("John 3");

    await user.click(screen.getByRole("button", { name: "John 4" }));
    expect(screen.getByText("John 4")).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchedChapters()).toEqual(["John 3", "John 4", "John 5"]),
    );

    // Once the pointer has left, paging fetches no further ahead.
    await user.unhover(screen.getByRole("button", { name: "John 5" }));
    await user.keyboard("{Enter}");
    await screen.findByText("John 5");
    expect(fetchedChapters()).toEqual(["John 3", "John 4", "John 5"]);
  });

  it("opens a chapter that is still being prefetched without a second request", async () => {
    let finish = () => {};
    getPassage.mockImplementation(({ query }) =>
      query === "John 4"
        ? new Promise((resolve) => {
            finish = () => resolve(esvChapter(query, ["text"]));
          })
        : Promise.resolve(esvChapter(query, ["text"])),
    );
    const user = userEvent.setup();
    render(<Reader startChapter={3} />);
    await screen.findByText("John 3");

    await user.click(screen.getByRole("button", { name: "John 4" }));
    expect(screen.getByText("Loading")).toBeInTheDocument();
    finish();

    expect(await screen.findByText("John 4")).toBeInTheDocument();
    expect(fetchedChapters().filter((q) => q === "John 4")).toHaveLength(1);
  });

  it("ignores a failed prefetch, and fetches again on opening", async () => {
    const user = userEvent.setup();
    render(<Reader startChapter={3} />);
    await screen.findByText("John 3");

    getPassage.mockRejectedValueOnce(new Error("network"));
    const next = screen.getByRole("button", { name: "John 4" });
    await user.hover(next);
    expect(screen.getByText("John 3")).toBeInTheDocument();
    expect(fetchedChapters()).toEqual(["John 3", "John 4"]);
    await user.click(next);

    expect(
      await screen.findByText("John 4", { selector: "p" }),
    ).toBeInTheDocument();
  });
});
