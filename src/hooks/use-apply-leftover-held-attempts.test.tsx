import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDueBadgeReleasedCount,
  resetDueBadgeSession,
} from "@/lib/due-badge-session";
import { DAY_MS, EASE_START, MAX_LEARN_STAGE } from "@/lib/memory-scheduler";

import {
  resetApplyLeftoverHeldAttemptsForTests,
  useLeftoverHeldAttemptsReady,
} from "./use-apply-leftover-held-attempts";

type LeftoverResult = {
  applied: number;
  verses: Array<{ verseRefId: string; schedule: Record<string, unknown> }>;
  passages: unknown[];
};

const emptyLeftover: LeftoverResult = {
  applied: 0,
  verses: [],
  passages: [],
};

const { applyMock, auth } = vi.hoisted(() => ({
  applyMock: vi.fn(() =>
    Promise.resolve({
      applied: 0,
      verses: [] as LeftoverResult["verses"],
      passages: [] as unknown[],
    }),
  ),
  auth: { isAuthenticated: true, isLoading: false },
}));

vi.mock("convex/react", () => ({
  useMutation: () => applyMock,
  useConvexAuth: () => auth,
}));

vi.mock("../../convex/_generated/api", () => ({
  api: {
    verseMemory: {
      applyLeftoverHeldAttempts: "verseMemory.applyLeftoverHeldAttempts",
    },
  },
}));

describe("useLeftoverHeldAttemptsReady", () => {
  beforeEach(() => {
    resetApplyLeftoverHeldAttemptsForTests();
    resetDueBadgeSession();
    applyMock.mockReset();
    applyMock.mockResolvedValue(emptyLeftover);
    auth.isAuthenticated = true;
    auth.isLoading = false;
  });

  it("stays unready until leftover apply settles, then is ready", async () => {
    let release: (value: typeof emptyLeftover) => void = () => {};
    applyMock.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const { result } = renderHook(() => useLeftoverHeldAttemptsReady());
    expect(result.current).toBe(false);
    expect(applyMock).toHaveBeenCalledWith({});

    release({ applied: 1, verses: [], passages: [] });
    await waitFor(() => {
      expect(result.current).toBe(true);
    });
  });

  it("notes leftover verses that the save moved off today's badge", async () => {
    applyMock.mockResolvedValue({
      applied: 1,
      verses: [
        {
          verseRefId: "verseRefs:v1",
          schedule: {
            status: "reviewing" as const,
            learnStage: MAX_LEARN_STAGE,
            stageReps: 0,
            ease: EASE_START,
            intervalDays: 1,
            dueAt: Date.now() + DAY_MS,
            consecutiveCorrect: 4,
            lapses: 0,
            earlyReviewApplied: false,
          },
        },
      ],
      passages: [],
    });

    renderHook(() => useLeftoverHeldAttemptsReady());
    await waitFor(() => {
      expect(getDueBadgeReleasedCount()).toBe(1);
    });
  });
});
