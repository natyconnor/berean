import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { verseAttemptAccuracy } from "@/components/memory/attempt/verse-attempt-quality";
import { getSessionNow } from "@/hooks/use-live-now";
import { diffWords } from "@/lib/diff-words";
import { DAY_MS } from "@/lib/memory-scheduler";
import { scheduleFromPassageView } from "@/lib/passage-view-schedule";
import { convexMock } from "@/test/convex-mock";
import { passageView } from "@/test/fixtures";
import {
  BAD_MISS,
  CLOSE_MISS,
  FIRST_ID,
  HELD_ID,
  PACK_ID,
  PASSAGE_ONE,
  PASSAGE_TWO,
  VERSE_REF_ID,
  applyHeldVerse,
  heldSchedule,
  holdVerse,
  recordPassage,
  recordVerse,
  span,
  stillDueSchedule,
} from "@/test/practice-board-kit";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type {
  OrderedVerse,
  PracticeCompositeSet,
} from "./practice-board-types";
import { usePracticeSaves, type PracticeSaveCard } from "./use-practice-saves";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const holdPassage = convexMock.mutation(api.passageMemory.holdAttempt);
const applyHeldPassage = convexMock.mutation(
  api.passageMemory.applyHeldAttempt,
);
const notePracticeRecital = convexMock.mutation(
  api.passageMemory.notePracticeRecital,
);

const NOW = getSessionNow();
/** When each try was made: not the run's clock, so the two can't be mixed up. */
const TRIED_AT = NOW + 5_000;
const WORDS = 9;
const EXACT = diffWords(PASSAGE_ONE, PASSAGE_ONE);
const MISS = diffWords(CLOSE_MISS, PASSAGE_ONE);
const MISS_ACCURACY = verseAttemptAccuracy(MISS);

const verse: OrderedVerse = {
  id: FIRST_ID,
  verseRefId: VERSE_REF_ID,
  reference: span(1, 1),
  ...stillDueSchedule,
};

const pack: PracticeCompositeSet = {
  packId: PACK_ID,
  packName: "Shepherd psalm",
  members: [span(1, 1), span(2, 2)],
  passageStatus: "reviewing",
};
const passage: OrderedVerse = {
  id: `unified:${PACK_ID}`,
  reference: span(1, 1),
  ...stillDueSchedule,
  composite: pack,
};
const passageText = `${PASSAGE_ONE} ${PASSAGE_TWO}`;
const reviewedPassage = passageView([], {
  status: "reviewing",
  intervalDays: 5,
  dueAt: NOW + 5 * DAY_MS,
});

function startRun(extra: Partial<Parameters<typeof usePracticeSaves>[0]> = {}) {
  const { result } = renderHook(() =>
    usePracticeSaves({
      kind: "review",
      scopeLabel: "Memory",
      verses: [verse, passage],
      skipLibraryIds: true,
      now: NOW,
      ...extra,
    }),
  );
  return result;
}

const verseCard: PracticeSaveCard = {
  verse,
  progress: verse,
  practiceOnly: false,
  reviewPassage: null,
  segments: [],
};
const passageCard: PracticeSaveCard = {
  verse: passage,
  progress: passage,
  practiceOnly: false,
  reviewPassage: pack,
  segments: [
    {
      reference: span(1, 1),
      text: PASSAGE_ONE,
      verses: [{ number: 1, text: PASSAGE_ONE }],
    },
    {
      reference: span(2, 2),
      text: PASSAGE_TWO,
      verses: [{ number: 2, text: PASSAGE_TWO }],
    },
  ],
};

/** The run as it opened: nothing graded, no rows, both cards still due. */
function expectNothingCounted(run: ReturnType<typeof startRun>) {
  expect(run.current.attempts).toEqual([]);
  expect(run.current.gradedIds.size).toBe(0);
  expect(run.current.progressByVerseId).toMatchObject({
    [verse.id]: stillDueSchedule,
    [passage.id]: stillDueSchedule,
  });
}

describe("usePracticeSaves on a verse", () => {
  it("counts a saved review: its schedule, one summary row, and graded", async () => {
    recordVerse.mockResolvedValue(heldSchedule);
    const run = startRun();
    const saved = await act(() =>
      run.current.record(verseCard, EXACT, WORDS, { now: TRIED_AT }),
    );

    expect(saved).toEqual({ ok: true, schedule: heldSchedule });
    expect(recordVerse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        mode: "review",
        stage: verse.learnStage,
        quality: "exact",
        accuracy: 100,
        wordCount: WORDS,
        now: TRIED_AT,
      }),
    );
    expect(run.current.progressByVerseId[verse.id]).toEqual({
      ...heldSchedule,
      lastReviewedAt: NOW,
    });
    expect([...run.current.gradedIds]).toEqual([verse.id]);
    expect(run.current.attempts).toEqual([
      {
        reference: verse.reference,
        accuracy: 100,
        offerPractice: true,
        schedule: heldSchedule,
        wordCount: WORDS,
      },
    ]);
  });

  it("changes nothing on a failed save, and a retry of the same try counts once (#558)", async () => {
    recordVerse
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(heldSchedule);
    const run = startRun();
    const send = () =>
      act(() => run.current.record(verseCard, EXACT, WORDS, { now: TRIED_AT }));

    expect(await send()).toEqual({ ok: false });
    expectNothingCounted(run);

    expect(await send()).toMatchObject({ ok: true });
    const { calls } = recordVerse.mock;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(run.current.attempts).toHaveLength(1);
    expect([...run.current.gradedIds]).toEqual([verse.id]);
  });

  it("saves First letters without counting it", async () => {
    recordVerse.mockResolvedValue(heldSchedule);
    const run = startRun();
    await act(() =>
      run.current.record(verseCard, EXACT, WORDS, {
        now: TRIED_AT,
        hint: "first-letters",
        holdSchedule: true,
      }),
    );

    expect(recordVerse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ hint: "first-letters", holdSchedule: true }),
    );
    expectNothingCounted(run);
  });

  it("sends nothing for a practice-only card", async () => {
    const run = startRun();
    const saved = await act(() =>
      run.current.record({ ...verseCard, practiceOnly: true }, EXACT, WORDS),
    );

    expect(saved).toEqual({ ok: true, schedule: null });
    expect(recordVerse).not.toHaveBeenCalled();
    expectNothingCounted(run);
  });

  it("shows another refresher's From memory in the summary as practice, unsaved", async () => {
    const run = startRun();
    await act(() =>
      run.current.record(verseCard, EXACT, WORDS, { skipSessionRow: true }),
    );

    expect(recordVerse).not.toHaveBeenCalled();
    expect(run.current.attempts).toEqual([
      { reference: verse.reference, accuracy: 100, displayOnly: true },
    ]);
    expect(run.current.gradedIds.size).toBe(0);
  });

  it("adopts a Learning save without a summary row", async () => {
    const next = { ...heldSchedule, status: "learning" as const, stageReps: 1 };
    recordVerse.mockResolvedValue(next);
    const run = startRun({ kind: "learning" });
    await act(() => run.current.record(verseCard, EXACT, WORDS));

    expect(recordVerse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ mode: "learn" }),
    );
    expect(run.current.progressByVerseId[verse.id]).toMatchObject(next);
    expect(run.current.attempts).toEqual([]);
    expect(run.current.gradedIds.size).toBe(0);
  });

  it("picks a run back up with its schedules, rows and graded cards", () => {
    const row = { reference: verse.reference, accuracy: 100 };
    const run = startRun({
      runState: {
        progress: { [verse.id]: heldSchedule },
        attempts: [row],
        graded: [verse.id],
      },
    });

    expect(run.current.progressByVerseId).toMatchObject({
      [verse.id]: heldSchedule,
      // Not in the saved run, so it opens as the queue has it.
      [passage.id]: stillDueSchedule,
    });
    expect(run.current.attempts).toEqual([row]);
    expect([...run.current.gradedIds]).toEqual([verse.id]);
  });
});

describe("usePracticeSaves on a verse's held miss", () => {
  const hold = (
    run: ReturnType<typeof startRun>,
    card: PracticeSaveCard = verseCard,
  ) => act(() => run.current.hold(card, MISS, WORDS, CLOSE_MISS, TRIED_AT));
  const apply = (run: ReturnType<typeof startRun>) =>
    act(() => run.current.applyHeld(verseCard, HELD_ID, MISS_ACCURACY, WORDS));

  it("holds the miss without counting it, then counts it once when applied", async () => {
    holdVerse.mockResolvedValue({ heldId: HELD_ID });
    applyHeldVerse.mockResolvedValue({ applied: true, schedule: heldSchedule });
    const run = startRun();

    expect(await hold(run)).toEqual({ ok: true, heldId: HELD_ID });
    expect(holdVerse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        verseRefId: VERSE_REF_ID,
        accuracy: MISS_ACCURACY,
        answer: CLOSE_MISS,
        mode: "review",
        wordCount: WORDS,
        now: TRIED_AT,
      }),
    );
    expectNothingCounted(run);

    expect(await apply(run)).toEqual({ ok: true, schedule: heldSchedule });
    expect(applyHeldVerse).toHaveBeenCalledExactlyOnceWith({ heldId: HELD_ID });
    expect(run.current.progressByVerseId[verse.id]).toMatchObject(heldSchedule);
    expect([...run.current.gradedIds]).toEqual([verse.id]);
    expect(run.current.attempts).toEqual([
      {
        reference: verse.reference,
        accuracy: MISS_ACCURACY,
        offerPractice: true,
        savedStatus: "reviewing",
      },
    ]);
  });

  it("reports a miss it couldn't hold", async () => {
    holdVerse.mockRejectedValue(new Error("offline"));
    const run = startRun();
    expect(await hold(run)).toEqual({ ok: false });

    // With no saved verse to hold it on, it doesn't ask the server.
    const unsaved = { ...verse, verseRefId: undefined };
    expect(await hold(run, { ...verseCard, verse: unsaved })).toEqual({
      ok: false,
    });
    expect(holdVerse).toHaveBeenCalledTimes(1);
    expectNothingCounted(run);
  });

  it("counts a miss once when applying it fails and is tried again", async () => {
    applyHeldVerse
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ applied: true, schedule: heldSchedule });
    const run = startRun();

    expect(await apply(run)).toEqual({ ok: false });
    expectNothingCounted(run);

    expect(await apply(run)).toMatchObject({ ok: true });
    expect(run.current.attempts).toHaveLength(1);
  });

  it("adds no row for a miss the server had already counted", async () => {
    applyHeldVerse.mockResolvedValue({ applied: false, schedule: null });
    const run = startRun();

    expect(await apply(run)).toEqual({ ok: true, schedule: null });
    expectNothingCounted(run);
  });

  it("lists the miss, then the From memory try that replaced it", async () => {
    recordVerse.mockResolvedValue(heldSchedule);
    const run = startRun();
    await act(() =>
      run.current.record(verseCard, EXACT, WORDS, {
        now: TRIED_AT,
        refresherUsed: true,
        replaceHeldId: HELD_ID,
        heldMissAccuracy: MISS_ACCURACY,
      }),
    );

    expect(recordVerse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ replaceHeldId: HELD_ID, refresherUsed: true }),
    );
    expect(run.current.attempts).toEqual([
      {
        reference: verse.reference,
        accuracy: MISS_ACCURACY,
        offerPractice: true,
      },
      {
        reference: verse.reference,
        accuracy: 100,
        offerPractice: true,
        refresherUsed: true,
        schedule: heldSchedule,
        wordCount: WORDS,
      },
    ]);
  });
});

describe("usePracticeSaves on a passage card", () => {
  const RECITED = diffWords(passageText, passageText);
  const PASSAGE_WORDS = 17;
  const passageRow = {
    reference: passage.reference,
    label: "Shepherd psalm",
    offerPractice: false,
    passage: { packId: PACK_ID, references: pack.members },
  };

  it("saves to the passage, and a retry of a failed save counts once (#558)", async () => {
    recordPassage
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(reviewedPassage);
    const run = startRun();
    const send = () =>
      act(() =>
        run.current.record(passageCard, RECITED, PASSAGE_WORDS, {
          now: TRIED_AT,
        }),
      );

    expect(await send()).toEqual({ ok: false });
    expectNothingCounted(run);

    expect(await send()).toMatchObject({ ok: true });
    const { calls } = recordPassage.mock;
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual(calls[0]);
    expect(calls[0]?.[0]).toMatchObject({
      packId: PACK_ID,
      accuracy: 100,
      now: TRIED_AT,
      verseScores: [
        { chapter: 23, verse: 1, accuracy: 100 },
        { chapter: 23, verse: 2, accuracy: 100 },
      ],
    });
    expect(recordVerse).not.toHaveBeenCalled();
    expect(run.current.progressByVerseId[passage.id]).toMatchObject({
      status: "reviewing",
      dueAt: reviewedPassage.dueAt,
    });
    expect([...run.current.gradedIds]).toEqual([passage.id]);
    expect(run.current.attempts).toEqual([
      {
        ...passageRow,
        accuracy: 100,
        schedule: scheduleFromPassageView(reviewedPassage),
        wordCount: PASSAGE_WORDS,
      },
    ]);
  });

  it("holds a miss, hints the verses it missed, and counts it when applied", async () => {
    const heldId = "held_2" as Id<"heldPassageAttempts">;
    holdPassage.mockResolvedValue({ heldId });
    applyHeldPassage.mockResolvedValue(reviewedPassage);
    const run = startRun();
    const answer = `${PASSAGE_ONE} ${BAD_MISS}`;
    const tokens = diffWords(answer, passageText);
    const accuracy = verseAttemptAccuracy(tokens);

    expect(
      await act(() =>
        run.current.hold(passageCard, tokens, PASSAGE_WORDS, answer, TRIED_AT),
      ),
    ).toEqual({ ok: true, heldId });
    expect(holdVerse).not.toHaveBeenCalled();
    expectNothingCounted(run);
    expect(run.current.passageHintTargets([])).toEqual([
      { chapter: 23, verse: 2 },
    ]);

    await act(() =>
      run.current.applyHeld(passageCard, heldId, accuracy, PASSAGE_WORDS),
    );
    expect(applyHeldPassage).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ heldId, packId: PACK_ID }),
    );
    expect(run.current.attempts).toEqual([
      {
        ...passageRow,
        accuracy,
        schedule: scheduleFromPassageView(reviewedPassage),
        wordCount: PASSAGE_WORDS,
      },
    ]);
  });

  it("sends nothing for First letters, and only clears shaky verses for practice", async () => {
    notePracticeRecital.mockResolvedValue(reviewedPassage);
    const run = startRun();
    await act(() =>
      run.current.record(passageCard, RECITED, PASSAGE_WORDS, {
        hint: "first-letters",
        holdSchedule: true,
      }),
    );
    expect(notePracticeRecital).not.toHaveBeenCalled();
    expectNothingCounted(run);

    await act(() =>
      run.current.record(passageCard, RECITED, PASSAGE_WORDS, {
        skipSessionRow: true,
      }),
    );
    expect(notePracticeRecital).toHaveBeenCalledTimes(1);
    expect(recordPassage).not.toHaveBeenCalled();
    expect(run.current.gradedIds.size).toBe(0);
    expect(run.current.attempts).toEqual([
      {
        reference: passage.reference,
        label: "Shepherd psalm",
        accuracy: 100,
        displayOnly: true,
      },
    ]);
  });
});
