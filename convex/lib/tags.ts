import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { normalizeTags, type TagMatchMode } from "../../src/lib/tag-utils";

export function matchesTagFilters(
  noteTags: string[],
  selectedTags: string[],
  matchMode: TagMatchMode,
): boolean {
  if (selectedTags.length === 0) return true;
  if (noteTags.length === 0) return false;

  const noteTagSet = new Set(normalizeTags(noteTags));
  if (matchMode === "all") {
    return selectedTags.every((tag) => noteTagSet.has(tag));
  }
  return selectedTags.some((tag) => noteTagSet.has(tag));
}

export async function syncUserTagsFromNote(
  ctx: Pick<MutationCtx, "db">,
  userId: Id<"users">,
  tags: string[],
  now: number,
  newTagSource: "custom" | "starter" = "custom",
): Promise<void> {
  const normalizedTags = normalizeTags(tags);
  for (const tag of normalizedTags) {
    const existing = await ctx.db
      .query("userTags")
      .withIndex("by_userId_tag", (q) => q.eq("userId", userId).eq("tag", tag))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        label: existing.label || tag,
        updatedAt: now,
        lastUsedAt: now,
      });
      continue;
    }

    await ctx.db.insert("userTags", {
      userId,
      tag,
      label: tag,
      source: newTagSource,
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
    });
  }
}
