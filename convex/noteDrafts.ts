import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { normalizeTags } from "../src/lib/tag-utils";
import { noteBodyToPlainText, noteBodyValue } from "./lib/noteContent";
import {
  noteDraftSummaryValue,
  verseRefSummaryValue,
} from "./lib/publicValues";

function toSummary(draft: Doc<"noteDrafts">) {
  return {
    _id: draft._id,
    clientKey: draft.clientKey,
    ...(draft.noteId ? { noteId: draft.noteId } : {}),
    content: draft.content,
    body: draft.body,
    tags: draft.tags,
    book: draft.book,
    chapter: draft.chapter,
    startVerse: draft.startVerse,
    endVerse: draft.endVerse,
    ...(draft.scope === "chapter" ? { scope: "chapter" as const } : {}),
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

async function findByClientKey(
  ctx: MutationCtx,
  userId: Id<"users">,
  clientKey: string,
): Promise<Doc<"noteDrafts"> | null> {
  const draft = await ctx.db
    .query("noteDrafts")
    .withIndex("by_userId_clientKey", (q) =>
      q.eq("userId", userId).eq("clientKey", clientKey),
    )
    .unique();
  if (draft && draft.userId !== userId) {
    throw new Error("Draft not found or access denied");
  }
  return draft;
}

async function findDeletion(
  ctx: MutationCtx,
  userId: Id<"users">,
  clientKey: string,
) {
  return await ctx.db
    .query("noteDraftDeletions")
    .withIndex("by_userId_clientKey", (q) =>
      q.eq("userId", userId).eq("clientKey", clientKey),
    )
    .unique();
}

async function writeDeletion(
  ctx: MutationCtx,
  userId: Id<"users">,
  clientKey: string,
): Promise<void> {
  const existing = await findDeletion(ctx, userId, clientKey);
  const deletedAt = Date.now();
  if (existing) {
    await ctx.db.patch(existing._id, { deletedAt });
    return;
  }
  await ctx.db.insert("noteDraftDeletions", {
    userId,
    clientKey,
    deletedAt,
  });
}

function deletionBlocksUpsert(
  deletedAt: number,
  clientUpdatedAt: number | undefined,
): boolean {
  if (clientUpdatedAt === undefined) return true;
  return clientUpdatedAt <= deletedAt;
}

async function requireOwnedNote(
  ctx: MutationCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
): Promise<void> {
  const note = await ctx.db.get(noteId);
  if (!note || note.userId !== userId) {
    throw new Error("Note not found or access denied");
  }
}

export async function deleteDraftsForNote(
  ctx: MutationCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
): Promise<void> {
  const drafts = await ctx.db
    .query("noteDrafts")
    .withIndex("by_userId_noteId", (q) =>
      q.eq("userId", userId).eq("noteId", noteId),
    )
    .collect();
  for (const draft of drafts) {
    await ctx.db.delete(draft._id);
    await writeDeletion(ctx, userId, draft.clientKey);
  }
}

export const listForChapter = query({
  args: { book: v.string(), chapter: v.number() },
  returns: v.array(noteDraftSummaryValue),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const drafts = await ctx.db
      .query("noteDrafts")
      .withIndex("by_userId_book_chapter", (q) =>
        q
          .eq("userId", userId)
          .eq("book", args.book)
          .eq("chapter", args.chapter),
      )
      .collect();
    const owned = drafts.filter((draft) => draft.userId === userId);
    owned.sort((a, b) => b.updatedAt - a.updatedAt);
    return owned.map(toSummary);
  },
});

export const upsert = mutation({
  args: {
    clientKey: v.string(),
    noteId: v.optional(v.id("notes")),
    body: noteBodyValue,
    tags: v.array(v.string()),
    verseRef: verseRefSummaryValue,
    clientUpdatedAt: v.optional(v.number()),
  },
  returns: v.union(v.id("noteDrafts"), v.null()),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    if (args.noteId) await requireOwnedNote(ctx, userId, args.noteId);
    const content = noteBodyToPlainText(args.body);
    const existing = await findByClientKey(ctx, userId, args.clientKey);
    const deletion = await findDeletion(ctx, userId, args.clientKey);

    if (
      deletion &&
      deletionBlocksUpsert(deletion.deletedAt, args.clientUpdatedAt)
    ) {
      if (existing) await ctx.db.delete(existing._id);
      return null;
    }
    if (deletion) await ctx.db.delete(deletion._id);

    if (content.trim().length === 0) {
      if (existing) await ctx.db.delete(existing._id);
      return null;
    }

    const now = Date.now();
    const tags = normalizeTags(args.tags);
    const verse = args.verseRef;
    const fields = {
      content,
      body: args.body,
      tags,
      book: verse.book,
      chapter: verse.chapter,
      startVerse: verse.startVerse,
      endVerse: verse.endVerse,
      scope: verse.scope,
      updatedAt: now,
      ...(args.noteId ? { noteId: args.noteId } : {}),
    };

    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }

    return await ctx.db.insert("noteDrafts", {
      userId,
      clientKey: args.clientKey,
      createdAt: now,
      ...fields,
    });
  },
});

export const remove = mutation({
  args: { clientKey: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const existing = await findByClientKey(ctx, userId, args.clientKey);
    if (existing) await ctx.db.delete(existing._id);
    await writeDeletion(ctx, userId, args.clientKey);
    return null;
  },
});
