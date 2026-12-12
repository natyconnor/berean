import type { RecordVerseAttemptResult } from "../../study/use-record-verse-attempt";
import { learnAgainLine } from "@/lib/memory-copy";
import type { MemoryScheduleSnapshot } from "@/lib/memory-schedule-preview";
import {
  isReviewPhase,
  type MemorySchedule,
  type MemoryStatus,
} from "@/lib/memory-scheduler";
import type {
  MemorySessionKind,
  MemorySessionLabel,
} from "@/lib/memory-session";
import { nextReviewLine } from "@/lib/review-session-attempts";

type ScheduleProgress = {
  status: MemoryStatus;
  learnStage: number;
  stageReps: number;
  dueAt: number;
  ease?: number;
  intervalDays?: number;
  consecutiveCorrect?: number;
  lapses?: number;
  earlyReviewApplied?: boolean;
};

export function scheduleSnapshotFrom(
  progress: ScheduleProgress,
): MemoryScheduleSnapshot {
  return {
    status: progress.status,
    learnStage: progress.learnStage,
    stageReps: progress.stageReps,
    dueAt: progress.dueAt,
    ease: progress.ease,
    intervalDays: progress.intervalDays,
    consecutiveCorrect: progress.consecutiveCorrect,
    lapses: progress.lapses,
    earlyReviewApplied: progress.earlyReviewApplied,
  };
}

export function scheduleFieldsFrom(verse: {
  ease?: number;
  intervalDays?: number;
  consecutiveCorrect?: number;
  lapses?: number;
  earlyReviewApplied?: boolean;
}): Pick<
  ScheduleProgress,
  | "ease"
  | "intervalDays"
  | "consecutiveCorrect"
  | "lapses"
  | "earlyReviewApplied"
> {
  return {
    ease: verse.ease,
    intervalDays: verse.intervalDays,
    consecutiveCorrect: verse.consecutiveCorrect,
    lapses: verse.lapses,
    earlyReviewApplied: verse.earlyReviewApplied,
  };
}

/** Where a review spent this session left the card: "Next review Thu". */
export function reviewedOutcomeLine(
  progress: Pick<ScheduleProgress, "status" | "learnStage" | "dueAt">,
  now: number,
): string {
  if (!isReviewPhase(progress.status)) {
    return learnAgainLine(progress.learnStage);
  }
  return nextReviewLine(progress, now);
}

export function sessionLabelFor(kind: MemorySessionKind): MemorySessionLabel {
  if (kind === "learning") return "Learning";
  if (kind === "review") return "Review";
  return "Practice";
}

export function recordModeFor(
  kind: MemorySessionKind,
): "learn" | "practice" | "review" {
  if (kind === "learning") return "learn";
  if (kind === "review") return "review";
  return "practice";
}

/** Skip the library-wide id map only when every verse card can record without it. */
export function sessionVersesCanSkipLibraryIds(
  verses: readonly { composite?: unknown; verseRefId?: unknown }[],
): boolean {
  return verses.every(
    (verse) => verse.composite !== undefined || verse.verseRefId !== undefined,
  );
}

export function toRecordedComposite(
  next: {
    schedule: MemorySchedule;
    members?: Extract<RecordVerseAttemptResult, { ok: true }>["unifiedMembers"];
  } | null,
): RecordVerseAttemptResult {
  if (!next) return { ok: false };
  return {
    ok: true,
    schedule: next.schedule,
    unifiedMembers: next.members,
  };
}
