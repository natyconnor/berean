import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { pacificDateKey, shiftPacificDate } from "../../src/lib/admin-stats";
import { isPreviewAdminStatsFlagHonored, loadDay } from "./adminStats";

export const ADMIN_STATS_PREVIEW_SEED_JOB = "adminStatsPreviewSeed";
const PREVIEW_HISTORY_DAYS = 90;
const PREVIEW_VISITOR_DAYS = 40;
const PREVIEW_PERSON_COUNT = 12;

function wave(dayIndex: number, amplitude: number, offset: number): number {
  return Math.max(
    0,
    Math.round(amplitude * (0.45 + 0.55 * Math.sin((dayIndex + offset) / 5))),
  );
}

function takePeople(
  people: Id<"users">[],
  count: number,
  start: number,
): Id<"users">[] {
  if (people.length === 0 || count <= 0) return [];
  const out: Id<"users">[] = [];
  for (let i = 0; i < count; i += 1) {
    const person = people[(start + i) % people.length];
    if (person) out.push(person);
  }
  return out;
}

/**
 * Preview-only history so `/admin` graphs have real lines. No-ops unless the
 * preview admin-stats flag is honored. Ready rows are left as they are.
 */
export async function seedPreviewAdminHistory(
  ctx: MutationCtx,
  now: number,
): Promise<{ seeded: boolean; days: number }> {
  if (!isPreviewAdminStatsFlagHonored()) {
    return { seeded: false, days: 0 };
  }
  const existing = await ctx.db
    .query("jobCompletions")
    .withIndex("by_name", (q) => q.eq("name", ADMIN_STATS_PREVIEW_SEED_JOB))
    .unique();
  if (existing && existing.progress?.running !== true) {
    return { seeded: false, days: 0 };
  }

  const people: Id<"users">[] = [];
  for (let i = 0; i < PREVIEW_PERSON_COUNT; i += 1) {
    people.push(await ctx.db.insert("users", {}));
  }

  const today = pacificDateKey(now);
  const yesterday = shiftPacificDate(today, -1);
  let days = 0;
  for (let i = PREVIEW_HISTORY_DAYS - 1; i >= 0; i -= 1) {
    const day = shiftPacificDate(yesterday, -i);
    const already = await loadDay(ctx, day);
    if (already?.ready) continue;
    if (already) await ctx.db.delete(already._id);
    const n = PREVIEW_HISTORY_DAYS - i;
    const visitorsOn = i < PREVIEW_VISITOR_DAYS;
    const active = takePeople(people, 2 + (n % 7), n);
    await ctx.db.insert("adminDailyStats", {
      day,
      ready: true,
      signups: wave(n, 4, 0),
      notes: wave(n, 18, 1),
      highlights: wave(n, 12, 2),
      verseLinks: wave(n, 8, 3),
      practiceTries: wave(n, 22, 4),
      versesMemorized: wave(n, 6, 5),
      versesMastered: wave(n, 3, 6),
      passagesMemorized: wave(n, 2, 7),
      passagesMastered: n % 9 === 0 ? 1 : 0,
      activeUserIds: active,
      practiceUserIds: takePeople(people, 1 + (n % 5), n + 3),
      ...(visitorsOn
        ? { visitorUserIds: takePeople(people, 3 + (n % 8), n + 1) }
        : {}),
    });
    days += 1;
  }

  if (!existing) {
    await ctx.db.insert("jobCompletions", {
      name: ADMIN_STATS_PREVIEW_SEED_JOB,
      completedAt: now,
      progress: { table: "done", cursor: null, running: false },
    });
  } else {
    await ctx.db.patch(existing._id, {
      completedAt: now,
      progress: { table: "done", cursor: null, running: false },
    });
  }
  return { seeded: true, days };
}
