import {
  isDueForLearning,
  isDueForReview,
  isLearningPhase,
  type MemoryAvailability,
  type MemorySchedule,
} from "./memory-scheduler";
import {
  isPassageDueForLearning,
  isPassageDueForReview,
  type PassageDueRow,
} from "./passage-due";

export type DueBadgeItemSignal = {
  key: string;
  countedBefore: boolean;
  countsAfter: boolean;
};

const releasedKeys = new Set<string>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function dueBadgeVerseKey(verseRefId: string): string {
  return `verse:${verseRefId}`;
}

export function dueBadgePassageKey(packId: string): string {
  return `passage:${packId}`;
}

export function dueBadgeUnifiedKey(packId: string): string {
  return `unified:${packId}`;
}

export function verseCountsInDueBadge(
  schedule: MemoryAvailability,
  now: number,
): boolean {
  return isDueForLearning(schedule, now) || isDueForReview(schedule, now);
}

/** After a save, stamp `lastReviewedAt` so lock detection matches `dueCount`. */
export function verseCountsInDueBadgeAfterSave(
  schedule: MemorySchedule,
  now: number,
): boolean {
  return verseCountsInDueBadge({ ...schedule, lastReviewedAt: now }, now);
}

export function passageCountsInDueBadge(
  row: PassageDueRow,
  now: number,
  tzOffsetMinutes: number,
): boolean {
  return (
    isPassageDueForReview(row, now) ||
    isPassageDueForLearning(row, now, tzOffsetMinutes)
  );
}

export function noteDueBadgeItem(signal: DueBadgeItemSignal): void {
  if (!(signal.countedBefore && !signal.countsAfter)) return;
  if (releasedKeys.has(signal.key)) return;
  releasedKeys.add(signal.key);
  notify();
}

export function subscribeDueBadgeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDueBadgeReleasedCount(): number {
  return releasedKeys.size;
}

export function resetDueBadgeSession(): void {
  if (releasedKeys.size === 0) return;
  releasedKeys.clear();
  notify();
}

export function noteVerseDueBadgeAfterSave(
  verseRefId: string,
  before: MemoryAvailability,
  after: MemorySchedule,
  now: number,
): void {
  noteDueBadgeItem({
    key: dueBadgeVerseKey(verseRefId),
    countedBefore: verseCountsInDueBadge(before, now),
    countsAfter: verseCountsInDueBadgeAfterSave(after, now),
  });
}

export function notePassageDueBadgeAfterSave(
  packId: string,
  before: PassageDueRow,
  after: PassageDueRow,
  now: number,
  tzOffsetMinutes: number,
): void {
  noteDueBadgeItem({
    key: dueBadgePassageKey(packId),
    countedBefore: passageCountsInDueBadge(before, now, tzOffsetMinutes),
    countsAfter: passageCountsInDueBadge(after, now, tzOffsetMinutes),
  });
}

export function notePassageDismissedDueBadge(
  packId: string,
  countedBefore: boolean,
): void {
  noteDueBadgeItem({
    key: dueBadgePassageKey(packId),
    countedBefore,
    countsAfter: false,
  });
}

/**
 * #506 F9: a unified recitation that lapses members into learning is on hold
 * pending a product decision. Send no badge signal for that miss.
 */
export function noteUnifiedReviewDueBadgeItem(
  packId: string,
  before: MemoryAvailability,
  after: MemorySchedule,
  now: number,
): void {
  if (isLearningPhase(after.status)) return;
  noteDueBadgeItem({
    key: dueBadgeUnifiedKey(packId),
    countedBefore: isDueForReview(before, now),
    countsAfter: isDueForReview(after, now),
  });
}

/** Practice / Review board: one card, one key. */
export function notePracticeBoardDueBadge(args: {
  unifiedPackId?: string;
  passagePackId?: string;
  verseRefId?: string;
  before: MemoryAvailability;
  after: MemorySchedule;
  now: number;
}): void {
  if (args.unifiedPackId) {
    noteUnifiedReviewDueBadgeItem(
      args.unifiedPackId,
      args.before,
      args.after,
      args.now,
    );
    return;
  }
  if (args.passagePackId) {
    noteDueBadgeItem({
      key: dueBadgePassageKey(args.passagePackId),
      countedBefore: isDueForReview(args.before, args.now),
      countsAfter: isDueForReview(args.after, args.now),
    });
    return;
  }
  if (args.verseRefId) {
    noteVerseDueBadgeAfterSave(
      args.verseRefId,
      args.before,
      args.after,
      args.now,
    );
  }
}

export function noteLeftoverHeldDueBadge(
  result: {
    verses: ReadonlyArray<{ verseRefId: string; schedule: MemorySchedule }>;
    passages: ReadonlyArray<PassageDueRow & { packId: string }>;
  },
  now: number,
  tzOffsetMinutes: number,
): void {
  for (const verse of result.verses) {
    noteDueBadgeItem({
      key: dueBadgeVerseKey(verse.verseRefId),
      countedBefore: true,
      countsAfter: verseCountsInDueBadgeAfterSave(verse.schedule, now),
    });
  }
  for (const passage of result.passages) {
    noteDueBadgeItem({
      key: dueBadgePassageKey(passage.packId),
      countedBefore: true,
      countsAfter: passageCountsInDueBadge(passage, now, tzOffsetMinutes),
    });
  }
}
