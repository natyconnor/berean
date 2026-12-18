import type { WithoutSystemFields } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { ReviewLogRow } from "../../src/lib/dashboard-buckets";
import { countPracticeDay } from "./dayStamp";

function verseLog(
  row: Pick<
    Doc<"verseMemoryReviews">,
    "createdAt" | "accuracy" | "mode" | "stage" | "holdSchedule"
  >,
): ReviewLogRow {
  return {
    createdAt: row.createdAt,
    accuracy: row.accuracy,
    mode: row.mode,
    stage: row.stage,
    ...(row.holdSchedule ? { holdSchedule: true } : {}),
  };
}

/**
 * Every kind of passage try counts as practice, never toward accuracy.
 * Tries from before a Start over still count, since Start over keeps them.
 */
export function passageLog(
  row: Pick<Doc<"passageReviews">, "createdAt" | "accuracy">,
): ReviewLogRow {
  return { createdAt: row.createdAt, accuracy: row.accuracy, passage: true };
}

/**
 * Insert one `verseMemoryReviews` row and count it in the per-person day
 * totals. Every verse review insert goes through here.
 */
export async function insertVerseMemoryReview(
  ctx: MutationCtx,
  _timeZone: string | undefined,
  row: WithoutSystemFields<Doc<"verseMemoryReviews">>,
): Promise<void> {
  await ctx.db.insert("verseMemoryReviews", row);
  if (row.localDate) {
    await countPracticeDay(ctx, row.userId, row.localDate, verseLog(row));
  }
}
