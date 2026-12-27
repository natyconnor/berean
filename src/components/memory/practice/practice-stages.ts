import type { MemoryStatus } from "@/lib/memory-scheduler";

export interface PracticeChrome {
  dot: string;
  text: string;
  panel: string;
  railActive: string;
}

/** Read, before the verse has cleared a learning step. */
const NEW_CHROME: PracticeChrome = {
  dot: "bg-slate-400 dark:bg-slate-500",
  text: "text-slate-600 dark:text-slate-300",
  panel:
    "border-slate-400/30 bg-slate-400/5 dark:border-slate-500/25 dark:bg-slate-500/10",
  railActive:
    "border-slate-400/35 bg-slate-400/15 text-slate-950 dark:border-slate-500/35 dark:bg-slate-500/15 dark:text-slate-100",
};

/** Every later learning step, including From memory. */
const LEARNING_CHROME: PracticeChrome = {
  dot: "bg-amber-500",
  text: "text-amber-700 dark:text-amber-300",
  panel:
    "border-amber-500/30 bg-amber-500/5 dark:border-amber-400/25 dark:bg-amber-400/10",
  railActive:
    "border-amber-500/40 bg-amber-500/15 text-amber-950 dark:text-amber-100",
};

const REVIEWING_CHROME: PracticeChrome = {
  dot: "bg-sky-500",
  text: "text-sky-700 dark:text-sky-300",
  panel:
    "border-sky-500/25 bg-sky-500/5 dark:border-sky-400/20 dark:bg-sky-400/10",
  railActive: "border-sky-500/35 bg-sky-500/15 text-sky-950 dark:text-sky-100",
};

const MASTERED_CHROME: PracticeChrome = {
  dot: "bg-emerald-500",
  text: "text-emerald-700 dark:text-emerald-300",
  panel:
    "border-emerald-500/25 bg-emerald-500/5 dark:border-emerald-400/20 dark:bg-emerald-400/10",
  railActive:
    "border-emerald-500/35 bg-emerald-500/15 text-emerald-950 dark:text-emerald-100",
};

export function practiceChromeFor(
  learnStage: number,
  status?: MemoryStatus,
): PracticeChrome {
  if (status === "mastered") return MASTERED_CHROME;
  if (status === "reviewing") return REVIEWING_CHROME;
  return learnStage >= 1 ? LEARNING_CHROME : NEW_CHROME;
}

/**
 * 1-based step the learner is currently working on within the band.
 * `stageReps` is banked/completed count (0 before the first attempt).
 *
 * Call this for the live typing state. While a checked result is on screen,
 * callers should keep showing the step captured at Check — the journey bar
 * tracks completed work and may advance earlier than this label.
 */
export function currentStageStep(stageReps: number, required: number): number {
  const requirement = Math.max(1, required);
  return Math.min(Math.max(0, stageReps) + 1, requirement);
}
