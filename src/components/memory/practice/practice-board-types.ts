import type { MemoryStatus, PassageStatus } from "@/lib/memory-status";
import type { ReviewSessionAttempt } from "@/lib/review-session-attempts";

import type { Id } from "../../../../convex/_generated/dataModel";
import type { CardReference } from "../../study/study-card-model";

/**
 * A passage recited as one card: its pieces, in Bible order, graded once. The
 * board loads the concatenated text and sends the grade to
 * `passageMemory.recordAttempt` — no per-verse `verseMemory.recordAttempt`,
 * and no mega verse reference.
 */
export interface PracticeCompositeSet {
  packId: Id<"packs">;
  members: CardReference[];
  /** Pack name, used when this card sits in a mixed global review queue. */
  packName?: string;
  passageStatus: PassageStatus;
}

export interface PracticeVerse {
  /**
   * Owned `verseRefs` id when the session already resolved it (due queue,
   * library row, pack member). Recording uses this instead of joining every
   * hearted verse through `savedVerses.listAll`.
   */
  verseRefId?: Id<"verseRefs">;
  reference: CardReference;
  /** Server-authoritative memory rung for this verse (0..3). */
  learnStage: number;
  /**
   * Server-authoritative strong reps banked on the current band. Optional so
   * callers that don't (yet) surface it fall back to a fresh band; read
   * defensively via `stageReps ?? 0`.
   */
  stageReps?: number;
  /**
   * Lifecycle status. Needed so a verse that has already graduated to
   * reviewing/mastered shows a full journey bar instead of the From Memory
   * floor.
   */
  status?: MemoryStatus;
  /**
   * Next availability timestamp. For learning verses, a future `dueAt` means
   * today's session is done (soft lock until tomorrow).
   */
  dueAt?: number;
  /** Last graded attempt; with `dueAt`, distinguishes in-progress from locked. */
  lastReviewedAt?: number;
  /** Live SM-2 fields so review banners can preview "in N days" on Check. */
  ease?: number;
  intervalDays?: number;
  consecutiveCorrect?: number;
  lapses?: number;
  earlyReviewApplied?: boolean;
  /**
   * Present on a passage's review card: the pieces whose text is concatenated
   * into one recitation.
   */
  composite?: PracticeCompositeSet;
}

/**
 * A run's live state, so a longer session can leave the board and open it
 * again later without the frozen queue undoing what was done in between.
 */
export interface PracticeRunState {
  /** Each card's live schedule, by card id. */
  progress: Readonly<Record<string, VerseProgress>>;
  /** Review grades so far, in session order. */
  attempts: readonly ReviewSessionAttempt[];
  /** Cards graded during the run, by id. */
  graded: readonly string[];
}

/** Live learning progress the board tracks per verse this session. */
export interface VerseProgress {
  learnStage: number;
  stageReps: number;
  status: MemoryStatus;
  dueAt: number;
  lastReviewedAt?: number;
  ease?: number;
  intervalDays?: number;
  consecutiveCorrect?: number;
  lapses?: number;
  earlyReviewApplied?: boolean;
}

/** One card of the run, as it was when the board opened. */
export interface OrderedVerse extends VerseProgress {
  id: string;
  verseRefId?: Id<"verseRefs">;
  reference: CardReference;
  composite?: PracticeCompositeSet;
}
