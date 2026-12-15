import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUserId } from "./lib/auth";
import { recordDeviceCheckIn, rememberTimeZone } from "./lib/dayStamp";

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
    return { serverNow };
  },
});
