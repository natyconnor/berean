import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock, LOADING } from "@/test/convex-mock";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useRecordVerseAttempt } from "./use-record-verse-attempt";

const listRecordingIds = convexMock.query(api.savedVerses.listRecordingIds);
const recordAttempt = convexMock.mutation(api.verseMemory.recordAttempt);

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@/lib/viewer-timezone", () => ({
  getViewerTimeZone: () => "America/Los_Angeles",
}));

const VERSE_REF_ID = "vr_john_3_16" as Id<"verseRefs">;
const reference = {
  book: "John",
  chapter: 3,
  startVerse: 16,
  endVerse: 16,
};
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

  it("records with the card verseRefId without waiting on the hearted list", async () => {
    listRecordingIds.mockReturnValue(LOADING);

    const { result } = renderHook(() => useRecordVerseAttempt());
    expect(result.current.heartedVersesReady).toBe(false);

    await act(async () => {
      await result.current.record({
        reference,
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

  it("falls back to listRecordingIds when the card has no verseRefId", async () => {
    listRecordingIds.mockReturnValue([
      {
        _id: "saved_1" as Id<"savedVerses">,
        verseRefId: VERSE_REF_ID,
        ...reference,
        createdAt: 0,
      },
    ]);

    const { result } = renderHook(() => useRecordVerseAttempt());
    expect(listRecordingIds).toHaveBeenCalledWith({});

    await act(async () => {
      await result.current.record({
        reference,
        tokens: exactTokens,
        stage: 0,
        mode: "practice",
      });
    });

    expect(recordAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        mode: "practice",
      }),
    );
  });

  it("does not subscribe to the mastery-ring listAll query", () => {
    listRecordingIds.mockReturnValue([]);
    renderHook(() => useRecordVerseAttempt());
    expect(convexMock.lastQueryArgs(api.savedVerses.listAll)).toBeUndefined();
  });

  it("skips the hearted-id list when session cards already have verseRefId", async () => {
    listRecordingIds.mockReturnValue(LOADING);

    const { result } = renderHook(() =>
      useRecordVerseAttempt({ skipLibraryIds: true }),
    );

    expect(convexMock.lastQueryArgs(api.savedVerses.listRecordingIds)).toBe(
      "skip",
    );
    expect(result.current.heartedVersesReady).toBe(true);

    await act(async () => {
      await result.current.record({
        reference,
        verseRefId: VERSE_REF_ID,
        tokens: exactTokens,
        stage: 0,
        mode: "practice",
      });
    });

    expect(recordAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        mode: "practice",
      }),
    );
  });

  it("does not record a skipLibraryIds attempt that has no verseRefId", async () => {
    listRecordingIds.mockReturnValue(LOADING);

    const { result } = renderHook(() =>
      useRecordVerseAttempt({ skipLibraryIds: true }),
    );

    let recorded: unknown;
    await act(async () => {
      recorded = await result.current.record({
        reference,
        tokens: exactTokens,
        stage: 0,
        mode: "practice",
      });
    });

    expect(recorded).toEqual({ ok: true, schedule: null });
    expect(recordAttempt).not.toHaveBeenCalled();
  });

  it("returns ok false when the mutation fails, not a silent null", async () => {
    listRecordingIds.mockReturnValue([]);
    recordAttempt.mockRejectedValue(new Error("network"));

    const { result } = renderHook(() => useRecordVerseAttempt());
    let recorded: unknown;
    await act(async () => {
      recorded = await result.current.record({
        reference,
        verseRefId: VERSE_REF_ID,
        tokens: exactTokens,
        stage: 3,
        mode: "review",
      });
    });

    expect(recorded).toEqual({ ok: false });
  });

  it("forwards hint, hold, refresherUsed, replaceHeldId, and a reused now", async () => {
    listRecordingIds.mockReturnValue([]);
    const heldId = "held_1" as Id<"heldVerseAttempts">;

    const { result } = renderHook(() => useRecordVerseAttempt());
    await act(async () => {
      await result.current.record({
        reference,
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
