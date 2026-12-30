import { MAX_LEARN_STAGE } from "@/lib/memory-scheduler";
import { MEMORY_STATUSES, type MemoryStatus } from "@/lib/memory-status";

export function normalizeStageIndex(stage: number): number {
  if (!Number.isFinite(stage)) return 0;
  return Math.min(MAX_LEARN_STAGE, Math.max(0, Math.trunc(stage)));
}

export function normalizeReps(reps: number): number {
  if (!Number.isFinite(reps)) return 0;
  return Math.max(0, Math.trunc(reps));
}

export function normalizeStatus(
  status: MemoryStatus | undefined,
): MemoryStatus {
  return status !== undefined && MEMORY_STATUSES.includes(status)
    ? status
    : "learning";
}
