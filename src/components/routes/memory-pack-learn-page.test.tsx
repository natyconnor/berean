import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSessionNow } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import { DONE_FOR_NOW_LABEL } from "@/components/memory/passage/passage-session-model";
import { convexMock } from "@/test/convex-mock";
import { esvChapter, packMember, packRow, passageView } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import { MemoryPackLearnPage } from "./memory-pack-learn-page";

const getPack = convexMock.query(api.packs.get);
const resolveMembers = convexMock.query(api.packs.resolveMembers);
const getForPack = convexMock.query(api.passageMemory.getForPack);

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const { leftovers } = vi.hoisted(() => ({ leftovers: { ready: true } }));

vi.mock("@/hooks/use-apply-leftover-held-attempts", () => ({
  useLeftoverHeldAttemptsReady: () => leftovers.ready,
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useCanGoBack: () => false,
  useRouter: () => ({ history: { back: vi.fn() } }),
  useLocation: ({ select }: { select: (location: object) => unknown }) =>
    select({ href: "/memory", state: {} }),
  Link: () => null,
}));

vi.mock("@/routes/memory_.$packId.learn", () => ({
  Route: {
    useParams: () => ({ packId: "pack_1" }),
    useSearch: () => ({ return: "/memory?panel=pack:pack_1" }),
  },
}));

vi.mock("@/routes/memory_.$packId.practice", () => ({
  Route: { useParams: () => ({}), useSearch: () => ({}) },
}));

const psalm23 = esvChapter(
  "Psalm 23",
  [1, 2, 3, 4, 5, 6].map((number) => `Verse ${number} of the psalm.`),
);

function member(
  verse: number,
  status: "new" | "learning" | "reviewing",
  dueAt = getSessionNow(),
) {
  return packMember("Psalms", 23, verse, {
    status,
    learnStage: status === "new" ? 0 : status === "learning" ? 1 : 3,
    intervalDays: status === "reviewing" ? 4 : 0,
    dueAt,
  });
}

function renderLearn(members: ReturnType<typeof member>[]) {
  getPack.mockReturnValue(packRow("pack_1", { name: "Merced Team" }));
  resolveMembers.mockReturnValue(members);
  getForPack.mockReturnValue(null);
  return renderWithProviders(<MemoryPackLearnPage />);
}

describe("MemoryPackLearnPage", () => {
  beforeEach(() => {
    localStorage.clear();
    convexMock.query(api.savedVerses.listRecordingIds).mockReturnValue([]);
    convexMock.action(api.esv.getPassage).mockResolvedValue(psalm23);
    convexMock
      .action(api.esv.getChaptersBatch)
      .mockResolvedValue([{ chapter: 23, data: psalm23 }]);
  });

  it("reads the pack's verses only after leftover held misses are applied", async () => {
    leftovers.ready = false;
    const view = renderLearn([member(1, "new")]);
    expect(resolveMembers).not.toHaveBeenCalled();

    leftovers.ready = true;
    view.rerender(<MemoryPackLearnPage />);
    expect(await screen.findByText("Verse 1 of 1")).toBeInTheDocument();
  });

  it("learns only the pack's paced Up-next verses, not every one", async () => {
    renderLearn([1, 2, 3, 4, 5].map((verse) => member(verse, "new")));

    expect(await screen.findByText("Verse 1 of 3")).toBeInTheDocument();
    for (const verse of [1, 2, 3]) {
      expect(
        screen.getByRole("button", {
          name: new RegExp(`^Psalm 23:${verse} \\(`),
        }),
      ).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: /^Psalm 23:4 \(/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Psalm 23:5 \(/ }),
    ).not.toBeInTheDocument();
  });

  it("keeps open learning verses and fills only the free slots", async () => {
    renderLearn([
      member(1, "learning", getSessionNow() - 1000),
      member(2, "learning", getSessionNow() + DAY_MS),
      member(3, "reviewing"),
      member(4, "new"),
      member(5, "new"),
    ]);

    expect(await screen.findByText("Verse 1 of 2")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Psalm 23:1 \(/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^Psalm 23:4 \(/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Psalm 23:5 \(/ }),
    ).not.toBeInTheDocument();
  });

  it("sets the pack aside from That's enough for today", async () => {
    const now = getSessionNow();
    getPack.mockReturnValue(packRow("pack_1", { name: "Jude" }));
    resolveMembers.mockReturnValue([]);
    getForPack.mockReturnValue(
      passageView(
        [
          {
            index: 0,
            book: "Jude",
            chapter: 1,
            startVerse: 1,
            endVerse: 1,
            sectionIndex: 0,
            attachment: "attached",
            learnStage: 2,
            stageReps: 0,
            dueAt: now + DAY_MS,
          },
          {
            index: 1,
            book: "Jude",
            chapter: 1,
            startVerse: 2,
            endVerse: 2,
            sectionIndex: 0,
            attachment: "unreached",
            learnStage: 0,
            stageReps: 0,
          },
        ],
        {
          addsOnDay: 1,
          remainingIntroduces: 4,
          frontierIndex: 1,
          ropePieceIndexes: [0],
        },
      ),
    );

    renderWithProviders(<MemoryPackLearnPage />);

    await userEvent.click(
      screen.getByRole("button", { name: DONE_FOR_NOW_LABEL }),
    );

    const dismissed = localStorage.getItem("berean:learn-dismissed-packs");
    expect(dismissed).not.toBeNull();
    expect(dismissed).toContain("pack_1");
  });
});
