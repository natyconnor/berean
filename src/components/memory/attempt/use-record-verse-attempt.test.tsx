import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useRecordVerseAttempt } from "./use-record-verse-attempt";

const recordAttempt = convexMock.mutation(api.verseMemory.recordAttempt);

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

const VERSE_REF_ID = "vr_john_3_16" as Id<"verseRefs">;
const exactTokens = [{ text: "For", status: "match" as const }];
const schedule = {
  status: "learning" as const,
  learnStage: 1,
  stageReps: 0,
  ease: 2.3,
  intervalDays: 0,
  dueAt: 1,
  consecutiveCorrect: 1,
  lapses: 0,
  earlyReviewApplied: false,
};

describe("useRecordVerseAttempt", () => {
  beforeEach(() => {
    recordAttempt.mockResolvedValue(schedule);
  });

  it("records the try under the card's verseRefId", async () => {
    const { result } = renderHook(() => useRecordVerseAttempt());

    await act(async () => {
      await result.current({
        verseRefId: VERSE_REF_ID,
        tokens: exactTokens,
        stage: 0,
        mode: "learn",
      });
    });

    expect(recordAttempt).toHaveBeenCalledTimes(1);
    expect(recordAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        mode: "learn",
        timeZone: "America/Los_Angeles",
      }),
    );
  });

  it("records nothing without a verseRefId", async () => {
    const { result } = renderHook(() => useRecordVerseAttempt());

    let recorded: unknown;
    await act(async () => {
      recorded = await result.current({
        tokens: exactTokens,
        stage: 0,
        mode: "practice",
      });
    });

    expect(recorded).toEqual({ ok: true, schedule: null });
    expect(recordAttempt).not.toHaveBeenCalled();
  });

  it("returns ok false when the mutation fails, not a silent null", async () => {
    recordAttempt.mockRejectedValue(new Error("network"));

    const { result } = renderHook(() => useRecordVerseAttempt());
    let recorded: unknown;
    await act(async () => {
      recorded = await result.current({
        verseRefId: VERSE_REF_ID,
        tokens: exactTokens,
        stage: 3,
        mode: "review",
      });
    });

    expect(recorded).toEqual({ ok: false });
  });

  it("forwards hint, hold, refresherUsed, replaceHeldId, and a reused now", async () => {
    const heldId = "held_1" as Id<"heldVerseAttempts">;

    const { result } = renderHook(() => useRecordVerseAttempt());
    await act(async () => {
      await result.current({
        verseRefId: VERSE_REF_ID,
        tokens: exactTokens,
        stage: 3,
        mode: "review",
        hint: "first-letters",
        holdSchedule: true,
        refresherUsed: true,
        replaceHeldId: heldId,
        now: 1_700_000_000_000,
      });
    });

    expect(recordAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        hint: "first-letters",
        holdSchedule: true,
        refresherUsed: true,
        replaceHeldId: heldId,
        now: 1_700_000_000_000,
      }),
    );
  });
});
