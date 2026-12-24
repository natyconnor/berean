import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetApplyLeftoverHeldAttemptsForTests } from "@/hooks/use-apply-leftover-held-attempts";
import { convexMock } from "@/test/convex-mock";
import { inMemoryVerse, memoryStats } from "@/test/fixtures";
import { MemoryReviewPage } from "./memory-review-page";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  useCanGoBack: () => false,
}));

vi.mock("@/routes/memory/review", () => ({
  Route: { useSearch: () => ({}) },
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
      <span data-testid="remaining-due">{remainingDue}</span>
      <span data-testid="verse-count">{verses.length}</span>
      <span data-testid="verse-ref-id">{verses[0]?.verseRefId ?? ""}</span>
    </div>
  ),
}));

const dueQueue = convexMock.query(api.verseMemory.dueQueue);
const getMemoryStats = convexMock.query(api.verseMemory.memoryStats);
const leftoverApply = convexMock.mutation(
  api.verseMemory.applyLeftoverHeldAttempts,
);
type LeftoverResult = Awaited<ReturnType<typeof leftoverApply>>;

function dueVerse(startVerse: number) {
  const { memory } = inMemoryVerse("Psalms", 23, startVerse, {
    status: "reviewing",
    learnStage: 3,
    dueAt: 1,
  });
  return {
    ...memory,
    kind: "verse" as const,
    _id: `vm_${startVerse}` as Id<"verseMemory">,
    verseRefId: `vr_${startVerse}` as Id<"verseRefs">,
    book: "Psalms",
    chapter: 23,
    startVerse,
    endVerse: startVerse,
    createdAt: 0,
  };
}

describe("MemoryReviewPage", () => {
  beforeEach(() => {
    resetApplyLeftoverHeldAttemptsForTests();
    leftoverApply.mockResolvedValue({
      applied: 0,
      verses: [],
      passages: [],
    });
    dueQueue.mockReturnValue([dueVerse(1), dueVerse(2)]);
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
    expect(screen.getByTestId("verse-ref-id")).toHaveTextContent("vr_1");

    expect(convexMock.lastQueryArgs(api.verseMemory.dueQueue)).toBe("skip");
    expect(convexMock.lastQueryArgs(api.verseMemory.memoryStats)).toBe("skip");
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

    dueQueue.mockReturnValue([dueVerse(2)]);
    getMemoryStats.mockReturnValue(
      memoryStats({ reviewing: 10, total: 10, due: 79 }),
    );
    release({ applied: 1, verses: [], passages: [] });

    await waitFor(() => {
      expect(screen.getByTestId("verse-count")).toHaveTextContent("1");
    });
    expect(screen.getByTestId("verse-ref-id")).toHaveTextContent("vr_2");
    expect(screen.queryByTestId("verse-ref-id")).not.toHaveTextContent("vr_1");
  });

  it("after a mid-step-2 reload, waits for leftover apply then omits the counted verse from due", async () => {
    let release: (value: LeftoverResult) => void = () => {};
    leftoverApply.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    render(<MemoryReviewPage />);
    expect(screen.queryByTestId("verse-count")).not.toBeInTheDocument();

    dueQueue.mockReturnValue([dueVerse(2)]);
    release({ applied: 1, verses: [], passages: [] });

    await waitFor(() => {
      expect(screen.getByTestId("verse-count")).toHaveTextContent("1");
    });
    expect(screen.getByTestId("verse-ref-id")).toHaveTextContent("vr_2");
  });
});
