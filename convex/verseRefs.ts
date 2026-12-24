import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUserId } from "./lib/auth";
import { findOrCreateVerseRefId } from "./lib/verseRefs";

export const findOrCreate = mutation({
  args: {
    book: v.string(),
    chapter: v.number(),
    startVerse: v.number(),
    endVerse: v.number(),
    scope: v.optional(v.literal("chapter")),
  },
  returns: v.id("verseRefs"),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    return await findOrCreateVerseRefId(ctx, userId, args);
  },
});
