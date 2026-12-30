import { expect, it } from "vitest";

import type { Id } from "../../convex/_generated/dataModel";
import { insertPassageMemory } from "../../convex/lib/passageMemory";
import { insertVerseMemory } from "../../convex/lib/verseMemory";
import { clearRetiredFields } from "../../convex/migrations";
import {
  createFakeConvexCtx,
  handlerOf,
  type FakeConvexCtx,
} from "@/test/fake-convex-ctx";
import { initialSchedule } from "./memory-scheduler";

const USER = "users:u1" as Id<"users">;
const NOW = 1_700_000_000_000;

const clear = handlerOf(clearRetiredFields);

/** Run the job and every batch it schedules. */
async function runToEnd(fake: FakeConvexCtx, batchSize: number) {
  let result = await clear(fake.ctx, { batchSize });
  for (let next = 0; next < fake.scheduled.length; next += 1) {
    result = await clear(fake.ctx, fake.scheduled[next][2] as object);
  }
  fake.scheduled.length = 0;
  return result;
}

async function insertVerse(fake: FakeConvexCtx, index: number) {
  return await insertVerseMemory(
    fake.ctx,
    {
      userId: USER,
      verseRefId: `verseRefs:${index}` as Id<"verseRefs">,
      ...initialSchedule(NOW),
      inMemory: true,
      createdAt: NOW,
    },
    NOW,
  );
}

it("removes the retired fields from all three tables and nothing else", async () => {
  const fake = createFakeConvexCtx();
  for (let index = 0; index < 3; index += 1) await insertVerse(fake, index);
  await insertPassageMemory(fake.ctx, {
    userId: USER,
    packId: "packs:p1" as Id<"packs">,
    now: NOW,
    plan: { status: "building", pieces: [], schedule: initialSchedule(NOW) },
  });
  const tables = ["verseMemory", "passageMemory", "passageMemoryDue"] as const;
  const before = tables.map((table) => fake.rows(table));

  // The last verse never had the old field, like a verse memorized today.
  for (const row of before[0].slice(0, 2)) {
    await fake.ctx.db.patch(row._id as Id<"verseMemory">, { isHearted: false });
  }
  await fake.ctx.db.patch(before[1][0]._id as Id<"passageMemory">, {
    migratedAt: 1,
    unheartedCount: 0,
    keptHeartCount: 0,
    migrationBannerDismissed: true,
  });
  await fake.ctx.db.patch(before[2][0]._id as Id<"passageMemoryDue">, {
    learningDueAt: 1,
    solidCount: 0,
    attachedCount: 0,
    pieceCount: 0,
  });

  await expect(runToEnd(fake, 2)).resolves.toEqual({
    cleared: 4,
    isDone: true,
  });
  expect(tables.map((table) => fake.rows(table))).toEqual(before);

  await expect(runToEnd(fake, 2)).resolves.toEqual({
    cleared: 0,
    isDone: true,
  });
});
