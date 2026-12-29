import { useState } from "react";
import { useMutation } from "convex/react";

import type { CompositePassageSegment } from "@/hooks/use-esv-composite-passage";
import { devLog } from "@/lib/dev-log";
import type { DiffToken } from "@/lib/diff-words";
import { notePracticeBoardDueBadge } from "@/lib/due-badge-session";
import type { MemorySchedule } from "@/lib/memory-scheduler";
import type { MemorySessionKind } from "@/lib/memory-session";
import { scheduleFromPassageView } from "@/lib/passage-view-schedule";
import type { ReviewSessionAttempt } from "@/lib/review-session-attempts";
import { saveStamp } from "@/lib/server-clock";
import { formatVerseRefTitle } from "@/lib/verse-ref-utils";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  classifyVerseAttempt,
  verseAttemptAccuracy,
} from "@/components/memory/attempt/verse-attempt-quality";
import type { RecordVerseAttemptResult } from "@/components/memory/attempt/use-record-verse-attempt";
import { useVersePracticeAttempt } from "@/components/memory/attempt/use-verse-practice-attempt";
import { useFirstMasteredToast } from "../celebrate/use-milestone-hint";
import { verseScores } from "../passage/passage-session-model";
import {
  passageVersesIn,
  usePassageReview,
  type ReviewSave,
} from "../passage/use-passage-review";
import { recordModeFor, scheduleFieldsFrom } from "./practice-board-helpers";
import type {
  OrderedVerse,
  PracticeCompositeSet,
  PracticeRunState,
  VerseProgress,
} from "./practice-board-types";
import type { HeldAttemptId } from "./use-held-miss";

/** The card a try was made on, as it was on screen. */
export interface PracticeSaveCard {
  verse: OrderedVerse;
  /** Its live schedule before the try. */
  progress: VerseProgress;
  /** Its tries record nothing. */
  practiceOnly: boolean;
  /** Set on a Memorized passage in Review, whose tries save to the passage. */
  reviewPassage: PracticeCompositeSet | null;
  /** The passage's text verse by verse, to score each verse. */
  segments: readonly CompositePassageSegment[];
}

/** How a card's try is saved, beyond its tokens. */
export interface RecordOptions {
  /** When the try was made. A retry sends the same time, so it counts once. */
  now?: number;
  hint?: "first-letters";
  holdSchedule?: boolean;
  refresherUsed?: boolean;
  replaceHeldId?: HeldAttemptId;
  skipSessionRow?: boolean;
  heldMissAccuracy?: number;
}

export type HoldResult = { ok: true; heldId: HeldAttemptId } | { ok: false };

/**
 * Saves a practice run's tries and keeps what they changed: each card's live
 * schedule, the review grades for the summary, and the cards already graded.
 *
 * A failed save returns `{ ok: false }` and changes none of it. The card shows
 * the error and sends the same try again.
 */
export function usePracticeSaves({
  kind,
  scopeLabel,
  verses,
  skipLibraryIds,
  runState,
  now,
}: {
  kind: MemorySessionKind;
  /** Names a passage's summary row when its pack has no name of its own. */
  scopeLabel: string;
  /** The run's cards, as they were when the board opened. */
  verses: readonly OrderedVerse[];
  /** Every verse card carries its own `verseRefId`. */
  skipLibraryIds: boolean;
  /** Pick a run back up where it was left. Read once, at mount. */
  runState?: PracticeRunState;
  now: number;
}) {
  const isReview = kind === "review";
  const { recordWithSeqAdopt } = useVersePracticeAttempt(recordModeFor(kind), {
    skipLibraryIds,
  });
  const holdAttempt = useMutation(api.verseMemory.holdAttempt);
  const applyHeldAttempt = useMutation(api.verseMemory.applyHeldAttempt);
  // A due Memorized passage in Review: S11's held miss and refresher run on
  // its one card (S16).
  const passageReview = usePassageReview();
  const celebrateMastered = useFirstMasteredToast();

  const [attempts, setAttempts] = useState<ReviewSessionAttempt[]>(() => [
    ...(runState?.attempts ?? []),
  ]);
  // A review graded here and no longer due is spent: it opens read-only so a
  // second same-day recall can't reschedule it again.
  const [gradedIds, setGradedIds] = useState<ReadonlySet<string>>(
    () => new Set(runState?.graded),
  );
  // Live per-verse learning progress. Seeded from the frozen snapshot, then
  // advanced by adopting the server-authoritative `learnStage`/`stageReps`/
  // `status`/`dueAt` returned by each recorded attempt, so the fade dial moves
  // in-session (and graduation hands the bar over to progress toward mastered).
  const [progressByVerseId, setProgressByVerseId] = useState<
    Record<string, VerseProgress>
  >(() =>
    Object.fromEntries(
      verses.map((verse) => [
        verse.id,
        runState?.progress[verse.id] ?? {
          learnStage: verse.learnStage,
          stageReps: verse.stageReps,
          status: verse.status,
          dueAt: verse.dueAt,
          lastReviewedAt: verse.lastReviewedAt,
          ...scheduleFieldsFrom(verse),
        },
      ]),
    ),
  );

  function adoptSchedule(verseId: string, next: MemorySchedule) {
    const before = progressByVerseId[verseId]?.status;
    if (next.status === "mastered" && before && before !== "mastered") {
      const verse = verses.find((item) => item.id === verseId);
      if (verse) {
        celebrateMastered(
          verse.composite
            ? (verse.composite.packName ?? scopeLabel)
            : formatVerseRefTitle(verse.reference),
        );
      }
    }
    setProgressByVerseId((prev) => ({
      ...prev,
      [verseId]: {
        learnStage: next.learnStage,
        stageReps: next.stageReps,
        status: next.status,
        dueAt: next.dueAt,
        lastReviewedAt: now,
        ease: next.ease,
        intervalDays: next.intervalDays,
        consecutiveCorrect: next.consecutiveCorrect,
        lapses: next.lapses,
        earlyReviewApplied: next.earlyReviewApplied,
      },
    }));
  }

  function noteDueBadge(card: PracticeSaveCard, after: MemorySchedule) {
    notePracticeBoardDueBadge({
      passagePackId: card.reviewPassage?.packId,
      verseRefId: card.verse.verseRefId,
      before: card.progress,
      after,
      now,
    });
  }

  function addRows(...rows: ReviewSessionAttempt[]) {
    setAttempts((prev) => [...prev, ...rows]);
  }

  /** The card's review is done for today, with these summary rows. */
  function countReview(verseId: string, ...rows: ReviewSessionAttempt[]) {
    setGradedIds((prev) =>
      prev.has(verseId) ? prev : new Set(prev).add(verseId),
    );
    addRows(...rows);
  }

  /**
   * One try on the Today passage card. First letters saves nothing; a
   * practice round only clears shaky verses; any other try counts, and a From
   * memory try after a held miss replaces it.
   */
  async function recordPassageTry(
    packId: Id<"packs">,
    segments: PracticeSaveCard["segments"],
    tokens: ReadonlyArray<DiffToken>,
    opts: RecordOptions | undefined,
  ): Promise<RecordVerseAttemptResult> {
    if (opts?.hint) return { ok: true, schedule: null };
    const save = passageSave(segments, tokens, opts?.now ?? Date.now());
    if (!save) return { ok: false };
    if (opts?.skipSessionRow) {
      await passageReview.notePractice(packId, save);
      return { ok: true, schedule: null };
    }
    try {
      const { view } = await passageReview.record(
        packId,
        opts?.refresherUsed ? { ...save, refresherUsed: true } : save,
        opts?.replaceHeldId !== undefined,
      );
      return { ok: true, schedule: scheduleFromPassageView(view) };
    } catch (error: unknown) {
      devLog.warn("passageMemory", "recordAttempt failed", error);
      return { ok: false };
    }
  }

  function sendTry(
    card: PracticeSaveCard,
    tokens: ReadonlyArray<DiffToken>,
    wordCount: number,
    opts: RecordOptions | undefined,
  ): Promise<RecordVerseAttemptResult> {
    const { verse, progress, reviewPassage } = card;
    if (reviewPassage) {
      return recordPassageTry(
        reviewPassage.packId,
        card.segments,
        tokens,
        opts,
      );
    }
    if (opts?.skipSessionRow) {
      // Try another on a verse is practice: neither step saves.
      return Promise.resolve({ ok: true, schedule: null });
    }
    return recordWithSeqAdopt(
      verse.id,
      {
        reference: verse.reference,
        verseRefId: verse.verseRefId,
        tokens,
        stage: progress.learnStage,
        wordCount,
        now: opts?.now,
        hint: opts?.hint,
        holdSchedule: opts?.holdSchedule,
        refresherUsed: opts?.refresherUsed,
        // A verse card only holds verse tries.
        replaceHeldId: opts?.replaceHeldId as
          Id<"heldVerseAttempts"> | undefined,
      },
      (schedule) => {
        if (opts?.holdSchedule) return;
        adoptSchedule(verse.id, schedule);
      },
    );
  }

  /** Save a checked try, or a finished Read. */
  async function record(
    card: PracticeSaveCard,
    tokens: ReadonlyArray<DiffToken>,
    wordCount: number,
    opts?: RecordOptions,
  ): Promise<RecordVerseAttemptResult> {
    if (card.practiceOnly) return { ok: true, schedule: null };
    const { verse } = card;
    const saved = await sendTry(card, tokens, wordCount, opts);
    if (opts?.holdSchedule || !saved.ok) return saved;
    if (saved.schedule) noteDueBadge(card, saved.schedule);

    const accuracy = verseAttemptAccuracy(tokens);
    if (opts?.skipSessionRow) {
      // Try another's From memory: the row shows it last, but it stays
      // practice (no schedule, average, or Refresh).
      if (isReview) {
        addRows({
          reference: verse.reference,
          accuracy,
          label: rowLabel(verse, scopeLabel),
          displayOnly: true,
        });
      }
      return saved;
    }
    if (verse.composite && saved.schedule) {
      adoptSchedule(verse.id, saved.schedule);
    }
    if (isReview && (saved.schedule || verse.composite)) {
      countReview(
        verse.id,
        ...(opts?.heldMissAccuracy !== undefined
          ? [countedRow(card, opts.heldMissAccuracy, scopeLabel)]
          : []),
        {
          ...countedRow(card, accuracy, scopeLabel),
          ...(opts?.refresherUsed ? { refresherUsed: true } : {}),
          ...(saved.schedule ? { schedule: saved.schedule, wordCount } : {}),
        },
      );
    }
    return saved;
  }

  /** Hold a cold miss on the server. Nothing counts until it is applied. */
  async function hold(
    { verse, progress, reviewPassage, segments }: PracticeSaveCard,
    tokens: ReadonlyArray<DiffToken>,
    wordCount: number,
    answer: string,
    triedAt: number,
  ): Promise<HoldResult> {
    if (reviewPassage) {
      const save = passageSave(segments, tokens, triedAt);
      if (!save) return { ok: false };
      try {
        const heldId = await passageReview.hold(reviewPassage.packId, save);
        return { ok: true, heldId };
      } catch (error: unknown) {
        devLog.warn("passageMemory", "holdAttempt failed", error);
        return { ok: false };
      }
    }
    const quality = classifyVerseAttempt(tokens);
    if (!quality || !verse.verseRefId) return { ok: false };
    try {
      const { heldId } = await holdAttempt({
        verseRefId: verse.verseRefId,
        quality,
        accuracy: verseAttemptAccuracy(tokens),
        answer,
        stage: progress.learnStage,
        mode: "review",
        now: triedAt,
        wordCount,
        tzOffsetMinutes: new Date(triedAt).getTimezoneOffset(),
        ...saveStamp(triedAt),
      });
      return { ok: true, heldId };
    } catch (error: unknown) {
      devLog.warn("verseMemory", "holdAttempt failed", error);
      return { ok: false };
    }
  }

  /** Count a held miss as the card's review. */
  async function applyHeld(
    card: PracticeSaveCard,
    heldId: HeldAttemptId,
    accuracy: number,
    wordCount: number,
  ): Promise<RecordVerseAttemptResult> {
    const { verse, reviewPassage } = card;
    try {
      const result = reviewPassage
        ? await passageReview.applyHeld().then((applied) => ({
            applied: applied !== null,
            schedule: applied?.view
              ? scheduleFromPassageView(applied.view)
              : null,
          }))
        : await applyHeldAttempt({
            // A verse card only holds verse tries.
            heldId: heldId as Id<"heldVerseAttempts">,
          });
      if (result.schedule) {
        adoptSchedule(verse.id, result.schedule);
        noteDueBadge(card, result.schedule);
      }
      if (isReview && result.applied) {
        countReview(verse.id, {
          ...countedRow(card, accuracy, scopeLabel),
          // A passage row keeps the applied schedule for its bar and date,
          // like its other counted rows.
          ...(result.schedule
            ? reviewPassage
              ? { schedule: result.schedule, wordCount }
              : { savedStatus: result.schedule.status }
            : {}),
        });
      }
      return { ok: true, schedule: result.schedule };
    } catch (error: unknown) {
      devLog.warn("verseMemory", "applyHeldAttempt failed", error);
      return { ok: false };
    }
  }

  return {
    /** Each card's live schedule, by card id. */
    progressByVerseId,
    /** Review grades so far, in session order. */
    attempts,
    /** Cards graded during the run, by id. */
    gradedIds,
    record,
    hold,
    applyHeld,
    /** Verses a passage's refresher hints: its shaky ones and a held miss's. */
    passageHintTargets: passageReview.hintTargets,
  };
}

/** A whole passage's try, scored verse by verse. Null with nothing to grade. */
function passageSave(
  segments: readonly CompositePassageSegment[],
  tokens: ReadonlyArray<DiffToken>,
  now: number,
): ReviewSave | null {
  const quality = classifyVerseAttempt(tokens);
  if (!quality) return null;
  return {
    quality,
    accuracy: verseAttemptAccuracy(tokens),
    now,
    verseScores: verseScores(tokens, passageVersesIn(segments)),
  };
}

/** A whole pack's summary row goes by its name. */
function rowLabel(
  { composite }: OrderedVerse,
  scopeLabel: string,
): string | undefined {
  return composite ? (composite.packName ?? scopeLabel) : undefined;
}

/** A counted try's summary row. A Today passage's can offer its Refresh. */
function countedRow(
  { verse, reviewPassage }: PracticeSaveCard,
  accuracy: number,
  scopeLabel: string,
): ReviewSessionAttempt {
  return {
    reference: verse.reference,
    accuracy,
    label: rowLabel(verse, scopeLabel),
    offerPractice: !verse.composite,
    ...(reviewPassage
      ? {
          passage: {
            packId: reviewPassage.packId,
            references: reviewPassage.members,
          },
        }
      : {}),
  };
}
