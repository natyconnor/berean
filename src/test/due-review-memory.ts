import { DAY_MS } from "@/lib/memory-scheduler";
import type { FakeConvexCtx } from "@/test/fake-convex-ctx";

import type { Doc, Id } from "../../convex/_generated/dataModel";

export const USER = "users:u1" as Id<"users">;
export const VERSE_REF = "verseRefs:v1" as Id<"verseRefs">;
/** 2026-07-12 04:30 UTC, still Saturday 2026-07-11 21:30 in Los Angeles. */
export const SAT_NIGHT_PDT = Date.parse("2026-07-12T04:30:00.000Z");

/** Give `USER` one Memorized verse that has been due for a day. */
export async function seedDueReviewMemory(
  fake: FakeConvexCtx,
  overrides: Partial<Doc<"verseMemory">> = {},
): Promise<Doc<"verseMemory">> {
  const id = await fake.ctx.db.insert("verseMemory", {
    userId: USER,
    verseRefId: VERSE_REF,
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 7,
    dueAt: SAT_NIGHT_PDT - DAY_MS,
    consecutiveCorrect: 4,
    lapses: 0,
    earlyReviewApplied: false,
    inMemory: true,
    createdAt: SAT_NIGHT_PDT - 30 * DAY_MS,
    ...overrides,
  });
  await fake.ctx.db.insert("userMemoryStats", {
    userId: USER,
    new: 0,
    learning: 0,
    reviewing: 1,
    mastered: 0,
    total: 1,
    updatedAt: SAT_NIGHT_PDT - DAY_MS,
  });
  return (await fake.ctx.db.get(id)) as Doc<"verseMemory">;
}
