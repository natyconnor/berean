import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDueBadgeSessionDelta,
  resetDueBadgeSession,
} from "@/lib/due-badge-session";
import { DAY_MS, EASE_START, MAX_LEARN_STAGE } from "@/lib/memory-scheduler";
import { convexMock } from "@/test/convex-mock";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  resetApplyLeftoverHeldAttemptsForTests,
  useLeftoverHeldAttemptsReady,
} from "./use-apply-leftover-held-attempts";

vi.mock("convex/react", () => import("@/test/convex-mock"));

const applyMock = convexMock.mutation(
  api.verseMemory.applyLeftoverHeldAttempts,
);
type LeftoverResult = Awaited<ReturnType<typeof applyMock>>;

describe("useLeftoverHeldAttemptsReady", () => {
  beforeEach(() => {
    resetApplyLeftoverHeldAttemptsForTests();
    resetDueBadgeSession();
  });

  it("stays unready until leftover apply settles, then is ready", async () => {
    let release: (value: LeftoverResult) => void = () => {};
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
          verseRefId: "verseRefs:v1" as Id<"verseRefs">,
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
      expect(getDueBadgeSessionDelta()).toBe(-1);
    });
  });
});
