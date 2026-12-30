import type { ReactElement } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { getSessionNow } from "@/hooks/use-live-now";
import { convexMock, LOADING } from "@/test/convex-mock";
import {
  esvChapter,
  packMember,
  packRow,
  passageView,
  piece,
} from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import { MemoryPackPracticePage } from "./memory-pack-practice-page";
import { MemoryPackReviewPage } from "./memory-pack-review-page";

const { navigateMock, leftovers, router } = vi.hoisted(() => ({
  navigateMock: vi.fn(),
  leftovers: { ready: true },
  router: {
    search: {},
    state: {},
    back: vi.fn(),
  },
}));

const recordPassageAttempt = convexMock.mutation(
  api.passageMemory.recordAttempt,
);
const notePracticeRecital = convexMock.mutation(
  api.passageMemory.notePracticeRecital,
);

vi.mock("@/hooks/use-apply-leftover-held-attempts", () => ({
  useLeftoverHeldAttemptsReady: () => leftovers.ready,
}));

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
  useRouter: () => ({ history: { back: router.back } }),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory/pack_1/review", state: router.state }),
}));

vi.mock("@/routes/memory_.$packId.review", () => ({
  Route: {
    useParams: () => ({ packId: "pack_1" }),
    useSearch: () => router.search,
  },
}));

vi.mock("@/routes/memory_.$packId.practice", () => ({
  Route: {
    useParams: () => ({ packId: "pack_1" }),
    useSearch: () => router.search,
  },
}));

const psalm23 = esvChapter("Psalm 23", [
  "The Lord is my shepherd; I shall not want.",
  "He makes me lie down in green pastures.",
  "He restores my soul.",
  "Even though I walk through the valley.",
  "You prepare a table before me.",
  "Surely goodness and mercy shall follow me.",
]);

function member(startVerse: number, endVerse: number) {
  return packMember("Psalms", 23, [startVerse, endVerse], {
    status: "reviewing",
    learnStage: 3,
    intervalDays: 1,
    consecutiveCorrect: 1,
    earlyReviewApplied: false,
    dueAt: getSessionNow() - 1000,
    isDue: true,
  });
}

function renderReview({
  passage = null,
  members = [member(1, 3), member(4, 6)],
  page = <MemoryPackReviewPage />,
}: {
  passage?: PassageView | null;
  members?: ReturnType<typeof member>[];
  page?: ReactElement;
} = {}) {
  convexMock
    .query(api.packs.get)
    .mockReturnValue(packRow("pack_1", { name: "Psalm 23", kind: "scope" }));
  convexMock.query(api.packs.resolveMembers).mockReturnValue(members);
  convexMock.query(api.passageMemory.getForPack).mockReturnValue(passage);
  convexMock.query(api.passageMemory.recentReviews).mockReturnValue(LOADING);
  convexMock.query(api.verseMemory.verseDetail).mockReturnValue(LOADING);

  return renderWithProviders(page);
}

describe("MemoryPackReviewPage", () => {
  beforeEach(() => {
    navigateMock.mockReset();
    sessionStorage.clear();
    leftovers.ready = true;
    router.search = {};
    router.state = {};
    router.back.mockReset();
    convexMock.action(api.esv.getPassage).mockResolvedValue(psalm23);
    convexMock
      .action(api.esv.getChaptersBatch)
      .mockResolvedValue([{ chapter: 23, data: psalm23 }]);
  });

  it("queues one card per due span", async () => {
    renderReview();

    expect(await screen.findByText("Verse 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Psalm 23:1–3 \(/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Psalm 23:4–6 \(/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/one recitation/)).not.toBeInTheDocument();
  });

  it("opens a reviewing passage only after leftover held misses are applied", async () => {
    leftovers.ready = false;
    const view = renderReview({ passage: reviewingPassage() });
    expect(screen.queryByLabelText("Your recited passage")).toBeNull();

    leftovers.ready = true;
    view.rerender(<MemoryPackReviewPage />);
    expect(
      await screen.findByLabelText("Your recited passage"),
    ).toBeInTheDocument();
  });

  it("recites a reviewing passage instead of its verses' cards", async () => {
    renderReview({ passage: reviewingPassage() });

    expect(
      await screen.findByRole("status", {
        name: "Session phase: Recite it all",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/one recitation/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Verse 1 of/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Psalm 23:1–3 \(/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Psalm 23 \(/ }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByLabelText("Your recited passage"),
    ).toBeInTheDocument();
  });

  const notDue = () => ({
    ...reviewingPassage(),
    dueAt: getSessionNow() + 3 * 24 * 60 * 60 * 1000,
  });

  describe("Practice anytime", () => {
    const page = <MemoryPackPracticePage />;
    const PACK_REVIEW = "/memory/pack_1/review";

    it("leaves out due verses and links to the pack's review", async () => {
      const later = {
        ...member(4, 6),
        dueAt: getSessionNow() + 24 * 60 * 60 * 1000,
        isDue: false,
      };
      renderReview({ members: [member(1, 3), later], page });

      expect(await screen.findByText("Verse 1 of 1")).toBeInTheDocument();
      expect(
        screen.getByText(/1 verse is due, so it's in Review\./),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Go to Review" }),
      ).toHaveAttribute("href", PACK_REVIEW);
    });

    it("offers Review when every verse is due", () => {
      renderReview({ page });

      expect(
        screen.getByText("2 verses are due, so they're in Review."),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
        "href",
        PACK_REVIEW,
      );
    });

    it("leaves a due passage to Review", () => {
      router.search = { return: "/memory" };
      renderReview({ passage: reviewingPassage(), page });

      expect(
        screen.getByText("Psalm 23 is due, so it's in Review."),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
        "href",
        `${PACK_REVIEW}?return=%2Fmemory`,
      );
      expect(screen.queryByLabelText("Your recited passage")).toBeNull();
    });

    it("keeps a passage open when it comes due mid-session", async () => {
      const view = renderReview({ passage: notDue(), page });
      await screen.findByLabelText("Your recited passage");

      convexMock
        .query(api.passageMemory.getForPack)
        .mockReturnValue(reviewingPassage());
      view.rerender(<MemoryPackPracticePage />);

      expect(screen.getByLabelText("Your recited passage")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Review" })).toBeNull();
    });
  });

  describe("passage Refresh (S13)", () => {
    const BACK_TO_PASSAGE = "Back to Psalm 23";

    it("opens a due ••• Refresh in the refresher and goes back to the passage page", async () => {
      router.search = { refresh: true, return: "/memory/pack_1" };
      renderReview({ passage: reviewingPassage() });

      expect(
        await screen.findByText("Refresh · First letters · 1 of 2"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/No hint text/)).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: BACK_TO_PASSAGE }),
      );
      expect(navigateMock).toHaveBeenCalledWith({
        href: "/memory/pack_1",
        replace: true,
        state: { refreshedPassage: "pack_1" },
      });
      expect(router.back).not.toHaveBeenCalled();
      expect(recordPassageAttempt).not.toHaveBeenCalled();
    });

    it("opens a not-due ••• Refresh from Practice, back to the passage page", async () => {
      router.search = { refresh: true, return: "/memory/pack_1" };
      renderReview({
        passage: notDue(),
        page: <MemoryPackPracticePage />,
      });

      expect(
        await screen.findByText("Refresh · First letters · 1 of 2"),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: BACK_TO_PASSAGE }),
      );
      expect(navigateMock).toHaveBeenCalledWith({
        href: "/memory/pack_1",
        replace: true,
        state: { refreshedPassage: "pack_1" },
      });
    });

    it("leaves a summary Refresh by going back to the summary", async () => {
      router.search = { refresh: true, return: "/memory" };
      router.state = { summaryRefresh: true };
      renderReview({
        passage: notDue(),
        page: <MemoryPackPracticePage />,
      });

      expect(
        await screen.findByText("Refresh · First letters · 1 of 2"),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Back to summary" }),
      );
      expect(router.back).toHaveBeenCalledTimes(1);
      expect(navigateMock).not.toHaveBeenCalled();
    });

    describe("on a Learning passage (S14)", () => {
      /** Verses 1–3 learned, 4–6 being learned. */
      const learning = (): PassageView => {
        const passage = reviewingPassage();
        return {
          ...passage,
          status: "building",
          dueAt: getSessionNow(),
          pieces: [
            passage.pieces[0],
            { ...passage.pieces[1], attachment: "learning", learnStage: 1 },
          ],
          frontierIndex: 1,
          ropePieceIndexes: [0],
        };
      };
      const LEARNED =
        "The Lord is my shepherd; I shall not want. He makes me lie down in green pastures. He restores my soul.";

      async function check(answer: string) {
        const box = await screen.findByLabelText("Your recited passage");
        await userEvent.click(box);
        await userEvent.paste(answer);
        await userEvent.click(
          screen.getByRole("button", { name: /Check answer/ }),
        );
        await screen.findByText(/% correct/);
      }

      // Any other mutation fails the test too: none of them is set up.
      function expectNothingSaved() {
        expect(recordPassageAttempt).not.toHaveBeenCalled();
        expect(notePracticeRecital).not.toHaveBeenCalled();
      }

      beforeEach(() => {
        router.search = { refresh: true, return: "/memory/pack_1" };
      });

      it("runs First letters, From memory and Continue back to the passage page, saving nothing", async () => {
        renderReview({
          passage: learning(),
          page: <MemoryPackPracticePage />,
        });
        expect(
          await screen.findByText("Refresh · First letters · 1 of 2"),
        ).toBeInTheDocument();
        expect(screen.getByText("Psalm 23:1–3")).toBeInTheDocument();
        await check(LEARNED);
        await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
        expect(
          await screen.findByText("Refresh · From memory · 2 of 2"),
        ).toBeInTheDocument();
        await check(LEARNED);
        expect(
          screen.getByText(
            "This was just practice, so your progress didn't change.",
          ),
        ).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: /Continue/ }));
        expect(navigateMock).toHaveBeenCalledTimes(1);
        expect(navigateMock).toHaveBeenCalledWith({
          href: "/memory/pack_1",
          replace: true,
          state: { refreshedPassage: "pack_1" },
        });
        expectNothingSaved();
      });

      it("goes back to the passage page on Back, saving nothing", async () => {
        renderReview({
          passage: learning(),
          page: <MemoryPackPracticePage />,
        });
        await screen.findByText("Refresh · First letters · 1 of 2");
        await userEvent.click(
          screen.getByRole("button", { name: "Back to Psalm 23" }),
        );
        expect(navigateMock).toHaveBeenCalledWith({
          href: "/memory/pack_1",
          replace: true,
          state: { refreshedPassage: "pack_1" },
        });
        expectNothingSaved();
      });
    });

    it("shows a kept passage summary as it was, and ignores another pack's", async () => {
      const dueAt = getSessionNow() + 24 * 60 * 60 * 1000;
      const snapshot = {
        kind: "passage",
        packId: "pack_1",
        title: "Psalm 23",
        attempts: [
          {
            reference: {
              book: "Psalms",
              chapter: 23,
              startVerse: 1,
              endVerse: 3,
            },
            label: "Psalm 23",
            accuracy: 65,
            offerPractice: false,
          },
        ],
        dueAt,
        status: "reviewing",
      };
      router.state = { sessionSummary: snapshot, refreshedPassage: "pack_1" };
      const kept = renderReview({ passage: notDue() });
      expect(
        screen.getByRole("heading", { name: "Review complete" }),
      ).toBeInTheDocument();
      expect(screen.getByText("65%")).toBeInTheDocument();
      expect(
        await screen.findByRole("button", { name: "Refresh Psalm 23" }),
      ).toHaveFocus();
      expect(screen.queryByLabelText("Your recited passage")).toBeNull();
      kept.unmount();

      router.state = { sessionSummary: { ...snapshot, packId: "pack_2" } };
      renderReview({ passage: reviewingPassage() });
      expect(
        await screen.findByLabelText("Your recited passage"),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Review complete" }),
      ).toBeNull();
    });
  });
});

function reviewingPassage() {
  return passageView(
    [
      piece(0, "solid", { endVerse: 3, learnStage: 3 }),
      piece(1, "solid", { startVerse: 4, endVerse: 6, learnStage: 3 }),
    ],
    {
      status: "reviewing",
      intervalDays: 1,
      dueAt: getSessionNow() - 1000,
      consecutiveCorrect: 1,
      frontierIndex: 2,
      ropePieceIndexes: [0, 1],
    },
  );
}
