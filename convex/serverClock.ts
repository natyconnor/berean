import { internalMutation, mutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { getCurrentUserId } from "./lib/auth";
import { recordDeviceCheckIn, rememberTimeZone } from "./lib/dayStamp";
import {
  runPracticeBackfillStep,
  startPracticeBackfill,
} from "./lib/practiceBackfill";

const continueRef = () => internal.serverClock.continuePracticeBackfill;

export const checkIn = mutation({
  args: {
    deviceId: v.string(),
    timeZone: v.optional(v.string()),
  },
  returns: v.object({ serverNow: v.number() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const serverNow = Date.now();
    if (args.timeZone !== undefined) {
      await rememberTimeZone(ctx, userId, args.timeZone, serverNow);
    }
    await recordDeviceCheckIn(ctx, userId, args.deviceId, serverNow);
    await startPracticeBackfill(ctx, userId, args.timeZone, continueRef());
    return { serverNow };
  },
});

/** The next batch of the per-person practice-day backfill. */
export const continuePracticeBackfill = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await runPracticeBackfillStep(ctx, userId, continueRef());
    return null;
  },
});
