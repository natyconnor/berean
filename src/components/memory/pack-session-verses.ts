import type { FunctionReturnType } from "convex/server";

import type { PracticeVerse } from "@/components/memory/practice/practice-board";
import { toPracticeVerse } from "@/components/memory/to-practice-verse";
import { sortSessionVerses } from "@/lib/memory-session-order";
import { packLearningToday } from "@/lib/pack-pacing";

import type { api } from "../../../convex/_generated/api";

export type PackSessionMember = FunctionReturnType<
  typeof api.packs.resolveMembers
>[number];

/**
 * A pack's learning session: started verses open today plus only its paced
 * Up-next verses (`members` in pack order, as `packs.resolveMembers` returns).
 */
export function packLearningSessionVerses(
  members: readonly PackSessionMember[],
  now: number,
): PracticeVerse[] {
  return sortSessionVerses(
    packLearningToday(members, now).map((member) => toPracticeVerse(member)),
  );
}

/** A pack's review session: each of its due verses. */
export function packReviewSessionVerses(
  members: readonly PackSessionMember[],
): PracticeVerse[] {
  return sortSessionVerses(
    members
      .filter((member) => member.isDue)
      .map((member) => toPracticeVerse(member)),
  );
}
