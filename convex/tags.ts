import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { recordNoteChange } from "./lib/onboarding";
import { syncUserTagsFromNote } from "./lib/tags";
import { normalizeTag, normalizeTags } from "../src/lib/tag-utils";

const MAX_CATALOG_ITEMS = 500;
const DEFAULT_BACKFILL_NOTE_LIMIT = 500;
const MAX_BACKFILL_NOTE_LIMIT = 2000;

const tagCatalogItem = v.object({
  tag: v.string(),
  label: v.string(),
  source: v.union(v.literal("custom"), v.literal("starter")),
});

function resolveLimit(
  limit: number | undefined,
  defaultLimit: number,
  maxLimit: number,
): number {
  if (typeof limit !== "number" || Number.isNaN(limit)) return defaultLimit;
  return Math.min(Math.max(Math.floor(limit), 1), maxLimit);
}

export const listCatalog = query({
  args: {},
  returns: v.array(tagCatalogItem),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];

    const rows = await ctx.db
      .query("userTags")
      .withIndex("by_userId_updatedAt", (q) => q.eq("userId", userId))
      .order("desc")
      .take(MAX_CATALOG_ITEMS);

    return rows
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((row) => ({
        tag: row.tag,
        label: row.label,
        source: row.source,
      }));
  },
});

export const addMany = mutation({
  args: {
    tags: v.array(v.string()),
    source: v.optional(v.union(v.literal("custom"), v.literal("starter"))),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();
    const normalizedTags = normalizeTags(args.tags);
    const source = args.source ?? "custom";

    for (const tag of normalizedTags) {
      const existing = await ctx.db
        .query("userTags")
        .withIndex("by_userId_tag", (q) =>
          q.eq("userId", userId).eq("tag", tag),
        )
        .first();

      if (existing) {
        await ctx.db.patch(existing._id, {
          label: existing.label || tag,
          source: existing.source === "custom" ? "custom" : source,
          updatedAt: now,
        });
        continue;
      }

      await ctx.db.insert("userTags", {
        userId,
        tag,
        label: tag,
        source,
        createdAt: now,
        updatedAt: now,
      });
    }

    return null;
  },
});

export const removeMany = mutation({
  args: { tags: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    for (const tag of normalizeTags(args.tags)) {
      const existing = await ctx.db
        .query("userTags")
        .withIndex("by_userId_tag", (q) =>
          q.eq("userId", userId).eq("tag", tag),
        )
        .first();
      if (existing) await ctx.db.delete(existing._id);
    }

    return null;
  },
});

export const removeCustomTagAndDetach = mutation({
  args: { tag: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const tag = normalizeTag(args.tag);

    if (!tag) {
      throw new Error("Tag is required");
    }

    const existing = await ctx.db
      .query("userTags")
      .withIndex("by_userId_tag", (q) => q.eq("userId", userId).eq("tag", tag))
      .first();

    if (existing && existing.source !== "custom") {
      throw new Error("Only custom tags can be deleted here");
    }

    if (existing) {
      await ctx.db.delete(existing._id);
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();

    const now = Date.now();
    for (const note of notes) {
      const normalizedNoteTags = normalizeTags(note.tags);
      if (!normalizedNoteTags.includes(tag)) continue;

      const nextTags = normalizedNoteTags.filter((noteTag) => noteTag !== tag);
      await ctx.db.patch(note._id, {
        tags: nextTags,
        updatedAt: now,
      });
      await recordNoteChange(ctx, userId, note, note.tags, nextTags);
    }

    return null;
  },
});

export const backfillCatalogFromNotes = mutation({
  args: { noteLimit: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const noteLimit = resolveLimit(
      args.noteLimit,
      DEFAULT_BACKFILL_NOTE_LIMIT,
      MAX_BACKFILL_NOTE_LIMIT,
    );
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(noteLimit);
    await syncUserTagsFromNote(
      ctx,
      userId,
      notes.flatMap((note) => note.tags),
      Date.now(),
    );
    return null;
  },
});
