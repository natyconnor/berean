import type { MemoryStatus, PassageStatus } from "@/lib/memory-status";

import type { Id } from "../../../convex/_generated/dataModel";
import type { VerseRef, VerseSpan } from "../../../shared/verse-ref";
import type { PracticeVerse } from "./practice/practice-board";

/** Where a verse or passage stands: every field of its card but its text. */
type Schedule = Omit<
  PracticeVerse,
  "verseRefId" | "reference" | "composite"
> & { status: MemoryStatus };

/** Rows carry more than this, so the fields are picked one by one. */
function scheduleOf(row: Schedule): Schedule {
  return {
    learnStage: row.learnStage,
    stageReps: row.stageReps,
    status: row.status,
    dueAt: row.dueAt,
    lastReviewedAt: row.lastReviewedAt,
    ease: row.ease,
    intervalDays: row.intervalDays,
    consecutiveCorrect: row.consecutiveCorrect,
    lapses: row.lapses,
    earlyReviewApplied: row.earlyReviewApplied,
  };
}

type VerseRow = VerseSpan & Schedule & { verseRefId: Id<"verseRefs"> };

/** Map a library / pack row into the Practice board's verse shape. */
export function toPracticeVerse(row: VerseRow): PracticeVerse {
  return {
    verseRefId: row.verseRefId,
    reference: {
      book: row.book,
      chapter: row.chapter,
      startVerse: row.startVerse,
      endVerse: row.endVerse,
    },
    ...scheduleOf(row),
  };
}

export type DueQueuePackEntry = Schedule & {
  kind: "pack";
  packId: Id<"packs">;
  packName: string;
  /** The passage's frozen pieces, never empty. */
  members: VerseRef[];
  passageStatus: PassageStatus;
};

type DueQueueVerseEntry = VerseRow & { kind?: "verse" };

/** Map a global due-queue row (verse or passage card) for Practice. */
export function dueQueueEntryToPracticeVerse(
  entry: DueQueueVerseEntry | DueQueuePackEntry,
): PracticeVerse {
  if (entry.kind !== "pack") return toPracticeVerse(entry);
  return {
    reference: entry.members[0],
    ...scheduleOf(entry),
    composite: {
      packId: entry.packId,
      packName: entry.packName,
      members: entry.members,
      passageStatus: entry.passageStatus,
    },
  };
}
