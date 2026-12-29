import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetApplyLeftoverHeldAttemptsForTests } from "@/hooks/use-apply-leftover-held-attempts";
import { convexMock } from "@/test/convex-mock";
import { dueVerse, memoryStats } from "@/test/fixtures";
import { MemoryReviewPage } from "./memory-review-page";
import { api } from "../../../convex/_generated/api";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

const router = vi.hoisted(() => ({ search: {} }));

vi.mock("@/routes/memory/review", () => ({
  Route: { useSearch: () => router.search },
}));

vi.mock("@/components/memory/practice/memory-session-runner", () => ({
  MemorySessionRunner: ({
    remainingDue,
    verses,
  }: {
    remainingDue?: number;
    verses: ReadonlyArray<{ verseRefId?: string }>;
  }) => (
    <div>
      <span data-testid="remaining-due">{remainingDue ?? "not known"}</span>
      <span data-testid="verse-count">{verses.length}</span>
      <span data-testid="verse-ref-id">{verses[0]?.verseRefId ?? ""}</span>
    </div>
  ),
}));

const dueQueue = convexMock.query(api.verseMemory.dueQueue);
const dueForVerse = convexMock.query(api.verseMemory.dueForVerse);
const getMemoryStats = convexMock.query(api.verseMemory.memoryStats);
const leftoverApply = convexMock.mutation(
  api.verseMemory.applyLeftoverHeldAttempts,
);
type LeftoverResult = Awaited<ReturnType<typeof leftoverApply>>;

describe("MemoryReviewPage", () => {
  beforeEach(() => {
    resetApplyLeftoverHeldAttemptsForTests();
    router.search = {};
    leftoverApply.mockResolvedValue({
      applied: 0,
      verses: [],
      passages: [],
    });
    dueQueue.mockReturnValue([
      dueVerse("Psalms", 23, 1),
      dueVerse("Psalms", 23, 2),
    ]);
    getMemoryStats.mockReturnValue(
      memoryStats({ reviewing: 10, total: 10, due: 80 }),
    );
  });

  it("freezes dueQueue and memoryStats then skips them", async () => {
    render(<MemoryReviewPage />);

    await waitFor(() => {
      expect(screen.getByTestId("verse-count")).toHaveTextContent("2");
    });
    expect(screen.getByTestId("remaining-due")).toHaveTextContent("78");
    expect(screen.getByTestId("verse-ref-id")).toHaveTextContent(
      "verse_Psalms_23_1",
    );

    expect(convexMock.lastQueryArgs(api.verseMemory.dueQueue)).toBe("skip");
    expect(convexMock.lastQueryArgs(api.verseMemory.memoryStats)).toBe("skip");
  });

  it("doesn't claim to know what else is due after a one-verse review", async () => {
    router.search = {
      book: "Psalms",
      chapter: 23,
      startVerse: 1,
      endVerse: 1,
    };
    dueForVerse.mockReturnValue(dueVerse("Psalms", 23, 1));
    render(<MemoryReviewPage />);

    await waitFor(() => {
      expect(screen.getByTestId("verse-count")).toHaveTextContent("1");
    });
    expect(screen.getByTestId("remaining-due")).toHaveTextContent("not known");
  });

  it("after a held-card reload, waits for leftover apply then omits the counted verse from due", async () => {
    let release: (value: LeftoverResult) => void = () => {};
    leftoverApply.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    render(<MemoryReviewPage />);
    expect(screen.queryByTestId("verse-count")).not.toBeInTheDocument();
    expect(convexMock.lastQueryArgs(api.verseMemory.dueQueue)).toBe("skip");
    expect(dueQueue).not.toHaveBeenCalled();
    expect(leftoverApply).toHaveBeenCalledWith({});

    dueQueue.mockReturnValue([dueVerse("Psalms", 23, 2)]);
    getMemoryStats.mockReturnValue(
      memoryStats({ reviewing: 10, total: 10, due: 79 }),
    );
    release({ applied: 1, verses: [], passages: [] });

    await waitFor(() => {
      expect(screen.getByTestId("verse-count")).toHaveTextContent("1");
    });
    expect(screen.getByTestId("verse-ref-id")).toHaveTextContent(
      "verse_Psalms_23_2",
    );
    expect(screen.queryByTestId("verse-ref-id")).not.toHaveTextContent(
      "verse_Psalms_23_1",
    );
  });
});
