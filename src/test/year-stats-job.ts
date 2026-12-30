import { getFunctionName } from "convex/server";
import {
  backfillYearStats,
  recheckListedYearsForReviewMinimum,
} from "../../convex/migrations";
import {
  buildYear,
  hide,
  readPage,
  refreshAll,
  save,
} from "../../convex/yearStats";
import type { FakeConvexCtx } from "./fake-convex-ctx";

type Handler = (ctx: unknown, args: object) => Promise<unknown>;

const HANDLERS = Object.fromEntries(
  Object.entries({
    "yearStats:buildYear": buildYear,
    "yearStats:hide": hide,
    "yearStats:readPage": readPage,
    "yearStats:refreshAll": refreshAll,
    "yearStats:save": save,
    "migrations:backfillYearStats": backfillYearStats,
    "migrations:recheckListedYearsForReviewMinimum":
      recheckListedYearsForReviewMinimum,
  }).map(([name, fn]) => [
    name,
    (fn as unknown as { _handler: Handler })._handler,
  ]),
);

export type JobCall = { name: string; args: Record<string, unknown> };

/** Run one year-stats function against `fake`, recording what it calls. */
export async function runYearStatsFunction(
  fake: FakeConvexCtx,
  name: string,
  args: object,
  calls: JobCall[] = [],
): Promise<unknown> {
  const handler = HANDLERS[name];
  if (!handler) throw new Error(`No handler for ${name}`);
  calls.push({ name, args: args as Record<string, unknown> });
  if (name !== "yearStats:buildYear") return await handler(fake.ctx, args);
  const run = (ref: unknown, inner: object) =>
    runYearStatsFunction(fake, getFunctionName(ref as never), inner, calls);
  const actionCtx = {
    runQuery: run,
    runMutation: run,
    scheduler: fake.ctx.scheduler,
  };
  return await handler(actionCtx, args);
}

/** What is waiting on the scheduler, by name. */
export function scheduledJobs(fake: FakeConvexCtx): JobCall[] {
  return fake.scheduled.map(([, ref, args]) => ({
    name: getFunctionName(ref as never),
    args: args as Record<string, unknown>,
  }));
}

/** Run everything scheduled, and whatever that schedules, in order. */
export async function drainYearStatsJobs(
  fake: FakeConvexCtx,
): Promise<JobCall[]> {
  const calls: JobCall[] = [];
  while (fake.scheduled.length > 0) {
    const [job] = scheduledJobs(fake);
    fake.scheduled.shift();
    await runYearStatsFunction(fake, job.name, job.args, calls);
  }
  return calls;
}
