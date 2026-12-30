import type { MemoryStatus } from "./memory-scheduler";

/** Lead-in for a hearted span the current Browse selection overlaps or matches. */
export function alreadyHeartedLeadIn(status?: MemoryStatus): string {
  switch (status) {
    case "learning":
      return "You've already started learning";
    case "reviewing":
      return "You've already memorized";
    case "mastered":
      return "You've already mastered";
    case "new":
    default:
      return "You've already hearted";
  }
}
