import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { countsTowardActivity } from "../../src/lib/dashboard-buckets";
import { pacificDateKey } from "../../src/lib/admin-stats";
import {
  bumpDay,
  countPassageStagesPage,
  countVerseStagesPage,
  fillEmptyDays,
  publishBackfilledRows,
} from "./adminStats";

export const BACKFILL_TABLES = [
  "users",
  "notes",
  "highlights",
  "verseLinks",
  "noteInlineVerseLinks",
  "verseMemoryReviews",
  "passageReviews",
  "verseMemory",
  "passageMemory",
  "fillEmpty",
  "publish",
] as const;

export type BackfillTable = (typeof BACKFILL_TABLES)[number];

export function nextBackfillTable(table: BackfillTable): BackfillTable | null {
  const index = BACKFILL_TABLES.indexOf(table);
  return BACKFILL_TABLES[index + 1] ?? null;
}

function dayIfBefore(ts: number, beforeDay: string): string | null {
  const day = pacificDateKey(ts);
  return day < beforeDay ? day : null;
}

export async function backfillSourcePage(
  ctx: MutationCtx,
  table: BackfillTable,
  cursor: string | null,
  beforeDay: string,
  now: number,
  batchSize: number,
): Promise<{ isDone: boolean; continueCursor: string | null }> {
  if (table === "verseMemory") {
    return await countVerseStagesPage(
      ctx,
      null,
      beforeDay,
      cursor,
      now,
      batchSize,
    );
  }
  if (table === "passageMemory") {
    return await countPassageStagesPage(
      ctx,
      null,
      beforeDay,
      cursor,
      batchSize,
    );
  }
  if (table === "fillEmpty") {
    const rows = await ctx.db.query("adminDailyStats").collect();
    const days = rows.map((row) => row.day).sort();
    const first = days[0];
    if (first) await fillEmptyDays(ctx, first, beforeDay);
    return { isDone: true, continueCursor: null };
  }
  if (table === "publish") {
    await publishBackfilledRows(ctx);
    return { isDone: true, continueCursor: null };
  }

  const result = await paginateSource(ctx, table, cursor, batchSize);
  for (const row of result.page) {
    await applySourceRow(ctx, table, row, beforeDay);
  }
  return { isDone: result.isDone, continueCursor: result.continueCursor };
}

type SourceRow = {
  _id: string;
  _creationTime: number;
  createdAt?: number;
  userId?: Id<"users">;
  imported?: boolean;
  holdSchedule?: boolean;
};

async function paginateSource(
  ctx: MutationCtx,
  table: Exclude<
    BackfillTable,
    "verseMemory" | "passageMemory" | "fillEmpty" | "publish"
  >,
  cursor: string | null,
  batchSize: number,
) {
  switch (table) {
    case "users":
      return await ctx.db
        .query("users")
        .paginate({ cursor, numItems: batchSize });
    case "notes":
      return await ctx.db
        .query("notes")
        .withIndex("by_createdAt")
        .paginate({ cursor, numItems: batchSize });
    case "highlights":
      return await ctx.db
        .query("highlights")
        .withIndex("by_createdAt")
        .paginate({ cursor, numItems: batchSize });
    case "verseLinks":
      return await ctx.db
        .query("verseLinks")
        .paginate({ cursor, numItems: batchSize });
    case "noteInlineVerseLinks":
      return await ctx.db
        .query("noteInlineVerseLinks")
        .paginate({ cursor, numItems: batchSize });
    case "verseMemoryReviews":
      return await ctx.db
        .query("verseMemoryReviews")
        .withIndex("by_createdAt")
        .paginate({ cursor, numItems: batchSize });
    case "passageReviews":
      return await ctx.db
        .query("passageReviews")
        .withIndex("by_createdAt")
        .paginate({ cursor, numItems: batchSize });
  }
}

async function applySourceRow(
  ctx: MutationCtx,
  table: BackfillTable,
  row: SourceRow,
  beforeDay: string,
): Promise<void> {
  if (table === "users") {
    const day = dayIfBefore(row._creationTime, beforeDay);
    if (day) await bumpDay(ctx, day, { signups: 1 });
    return;
  }
  if (table === "notes") {
    if (row.imported === true) return;
    const day = dayIfBefore(row.createdAt ?? row._creationTime, beforeDay);
    if (day) {
      await bumpDay(ctx, day, {
        notes: 1,
        ...(row.userId ? { activeUserId: row.userId } : {}),
      });
    }
    return;
  }
  if (table === "highlights") {
    const day = dayIfBefore(row.createdAt ?? row._creationTime, beforeDay);
    if (day && row.userId) {
      await bumpDay(ctx, day, { highlights: 1, activeUserId: row.userId });
    }
    return;
  }
  if (table === "verseLinks" || table === "noteInlineVerseLinks") {
    const day = dayIfBefore(row._creationTime, beforeDay);
    if (day) {
      await bumpDay(ctx, day, {
        verseLinks: 1,
        ...(row.userId ? { activeUserId: row.userId } : {}),
      });
    }
    return;
  }
  if (table === "verseMemoryReviews") {
    if (!countsTowardActivity(row)) return;
    const day = dayIfBefore(row.createdAt ?? row._creationTime, beforeDay);
    if (day && row.userId) {
      await bumpDay(ctx, day, {
        practiceTries: 1,
        activeUserId: row.userId,
        practiceUserId: row.userId,
      });
    }
    return;
  }
  if (table === "passageReviews") {
    const day = dayIfBefore(row.createdAt ?? row._creationTime, beforeDay);
    if (day && row.userId) {
      await bumpDay(ctx, day, {
        practiceTries: 1,
        activeUserId: row.userId,
        practiceUserId: row.userId,
      });
    }
  }
}
