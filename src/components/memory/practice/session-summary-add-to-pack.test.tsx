import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReviewSummary } from "@/components/memory/review-summary";
import { convexMock, pageOf } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { SessionComplete } from "./session-complete";
import { TodaySessionSummary } from "./today-session-summary";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const addVerse = convexMock.mutation(api.packs.addVerse);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/components/memory/celebrate/first-memorized-banner", () => ({
  FirstMemorizedBanner: () => null,
}));

const GENESIS_33_9 = {
  book: "Genesis",
  chapter: 33,
  startVerse: 9,
  endVerse: 9,
};
const JOHN_3_16 = { book: "John", chapter: 3, startVerse: 16, endVerse: 16 };

beforeEach(() => {
  addVerse.mockResolvedValue(null);
  convexMock.query(api.packs.listMine).mockReturnValue(
    pageOf([
      {
        _id: "pack_hope" as Id<"packs">,
        name: "Verses on hope",
        kind: "custom" as const,
        scope: undefined,
        passageRange: undefined,
        unifiedReviewEnabled: undefined,
        lastOpenedAt: 1,
        summary: {
          kind: "pack" as const,
          verseCount: 2,
          learned: 0,
          mastered: 0,
          today: 0,
        },
      },
    ]),
  );
});

describe("Add to pack on session summaries", () => {
  it("adds a learned verse to a pack from its summary row", async () => {
    renderWithProviders(
      <SessionComplete
        verses={[
          {
            id: "gen-33-9",
            reference: GENESIS_33_9,
            learnStage: 1,
            status: "learning",
          },
        ]}
        exitLabel="Done"
        onExit={() => {}}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Add Genesis 33:9 to a pack" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Verses on hope" }),
    );

    expect(addVerse).toHaveBeenCalledWith({
      id: "pack_hope",
      ...GENESIS_33_9,
    });
    expect(
      await screen.findByRole("button", { name: /Verses on hope\s*Added/ }),
    ).toBeDisabled();
  });

  it("offers it on reviewed verses, not on a pack recited as one passage", async () => {
    renderWithProviders(
      <ReviewSummary
        attempts={[
          { reference: JOHN_3_16, accuracy: 92 },
          {
            reference: {
              book: "Romans",
              chapter: 8,
              startVerse: 1,
              endVerse: 4,
            },
            accuracy: 80,
            label: "Romans 8",
            offerPractice: false,
          },
        ]}
        averageAccuracy={86}
        remaining={0}
        onDone={() => {}}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /Romans 8.* to a pack/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Add John 3:16 to a pack" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Verses on hope" }),
    );
    expect(addVerse).toHaveBeenCalledWith({
      id: "pack_hope",
      ...JOHN_3_16,
    });
  });

  it("leaves passages off the Today summary, keeping it on verse rows", () => {
    renderWithProviders(
      <TodaySessionSummary
        title="Today"
        passages={["Psalm 23"]}
        learned={[
          {
            id: "gen-33-9",
            reference: GENESIS_33_9,
            learnStage: 1,
            status: "learning",
          },
        ]}
        attempts={[{ reference: JOHN_3_16, accuracy: 100 }]}
        onDone={() => {}}
      />,
    );

    expect(
      screen
        .getAllByRole("button", { name: /to a pack$/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Add Genesis 33:9 to a pack", "Add John 3:16 to a pack"]);
    expect(
      screen.queryByRole("button", { name: /Psalm 23/ }),
    ).not.toBeInTheDocument();
  });
});
