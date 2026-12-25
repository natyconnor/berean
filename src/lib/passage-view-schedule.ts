import { MAX_LEARN_STAGE, type MemorySchedule } from "./memory-scheduler";
import type { PassageStatus } from "./memory-status";

/** A Memorized passage's saved schedule, in the shape a verse card adopts. */
export function scheduleFromPassageView(view: {
  status: PassageStatus;
  stageReps: number;
  ease: number;
  intervalDays: number;
  dueAt: number;
  consecutiveCorrect: number;
  lapses: number;
  earlyReviewApplied?: boolean;
}): MemorySchedule {
  return {
    status: view.status === "mastered" ? "mastered" : "reviewing",
    learnStage: MAX_LEARN_STAGE,
    stageReps: view.stageReps,
    ease: view.ease,
    intervalDays: view.intervalDays,
    dueAt: view.dueAt,
    consecutiveCorrect: view.consecutiveCorrect,
    lapses: view.lapses,
    earlyReviewApplied: view.earlyReviewApplied ?? false,
  };
}
