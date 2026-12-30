import {
  isDueForLearning,
  isDueForReview,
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

/** Per-key contribution vs the held dueCount (set, not add). */
const contributions = new Map<string, number>();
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

/**
 * Net badge change vs the held count: −1 when an item leaves today's due
 * set, +1 when one joins it. A later no-op (delta 0) leaves the existing
 * contribution; F6/F7 same-day work must not undo a release.
 */
export function noteDueBadgeItem(signal: DueBadgeItemSignal): void {
  const delta = (signal.countsAfter ? 1 : 0) - (signal.countedBefore ? 1 : 0);
  if (delta === 0) return;
  if (contributions.get(signal.key) === delta) return;
  contributions.set(signal.key, delta);
  notify();
}

export function subscribeDueBadgeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDueBadgeSessionDelta(): number {
  let sum = 0;
  for (const delta of contributions.values()) sum += delta;
  return sum;
}

export function resetDueBadgeSession(): void {
  if (contributions.size === 0) return;
  contributions.clear();
  notify();
}

export function noteVerseDueBadgeAfterSave(
  verseRefId: string,
  before: MemoryAvailability,
  after: MemorySchedule,
  now: number,
): void {
  const countedBefore = verseCountsInDueBadge(before, now);
  // Pack Up-next `new` verses are already in the held count. Do not +1
  // when they start learning.
  if (!countedBefore) return;
  noteDueBadgeItem({
    key: dueBadgeVerseKey(verseRefId),
    countedBefore,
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
  const countedBefore = passageCountsInDueBadge(before, now, tzOffsetMinutes);
  if (!countedBefore) return;
  noteDueBadgeItem({
    key: dueBadgePassageKey(packId),
    countedBefore,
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

/** Practice / Review board: one card, one key. */
export function notePracticeBoardDueBadge(args: {
  passagePackId?: string;
  verseRefId?: string;
  before: MemoryAvailability;
  after: MemorySchedule;
  now: number;
}): void {
  if (args.passagePackId) {
    const countedBefore = isDueForReview(args.before, args.now);
    if (!countedBefore) return;
    noteDueBadgeItem({
      key: dueBadgePassageKey(args.passagePackId),
      countedBefore,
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
