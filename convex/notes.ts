import {
  query,
  mutation,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { matchesTagFilters, syncUserTagsFromNote } from "./lib/tags";
import { normalizeTags } from "../src/lib/tag-utils";
import {
  extractVerseRefsFromNoteBody,
  noteBodyToPlainText,
  noteBodyValue,
  type NoteBodyInput,
} from "./lib/noteContent";
import { verseRefSummaryValue, type VerseRefSummary } from "./lib/publicValues";
import { recordNoteChange } from "./lib/onboarding";
import { findOrCreateVerseRefId } from "./lib/verseRefs";
import { getVerseRefBoundsErrorMessage } from "../shared/verse-ref-validation";
import { compareVerseRefs } from "../shared/compare-verse-refs";
import { formatVerseRef } from "../src/lib/verse-ref-utils";
import { deleteDraftsForNote } from "./noteDrafts";
import { toVerseRefSummary } from "./noteVerseLinks";
import { stampArgValidators, stampFor, type StampArgs } from "./lib/dayStamp";

const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 100;
/** The most results Convex text search returns; with tags, look through all. */
const MAX_TAGGED_TEXT_WINDOW = 1024;
/** The most notes a search by tag alone looks through, newest first. */
const MAX_TAG_SCAN = 2000;
const MAX_WORKSPACE_RESULTS = 100;

const noteBodySummary = v.union(noteBodyValue, v.null());

const workspaceSearchResult = v.object({
  noteId: v.id("notes"),
  content: v.string(),
  body: noteBodySummary,
  tags: v.array(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
  verseRefs: v.array(verseRefSummaryValue),
  primaryRef: v.union(verseRefSummaryValue, v.null()),
});

function resolveSearchLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || Number.isNaN(limit))
    return DEFAULT_SEARCH_LIMIT;
  return Math.min(Math.max(Math.floor(limit), 1), MAX_SEARCH_LIMIT);
}

function isVerseRefForUser(
  ref: Doc<"verseRefs"> | null,
  userId: Id<"users">,
): ref is Doc<"verseRefs"> {
  return !!ref && ref.userId === userId;
}

function assertValidInlineVerseRefs(body: NoteBodyInput) {
  const refs = extractVerseRefsFromNoteBody(body);
  for (const ref of refs) {
    const errorMessage = getVerseRefBoundsErrorMessage(ref);
    if (errorMessage) {
      throw new ConvexError(
        `Invalid inline verse reference "${formatVerseRef(ref)}": ${errorMessage}`,
      );
    }
  }
}

async function syncInlineVerseLinksForNote(
  ctx: MutationCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
  body: NoteBodyInput | undefined,
) {
  const existingLinks = await ctx.db
    .query("noteInlineVerseLinks")
    .withIndex("by_userId_noteId", (q) =>
      q.eq("userId", userId).eq("noteId", noteId),
    )
    .collect();

  if (!body) {
    for (const link of existingLinks) {
      await ctx.db.delete(link._id);
    }
    return;
  }

  const refs = extractVerseRefsFromNoteBody(body);
  const targetIds = new Set<Id<"verseRefs">>();
  for (const ref of refs) {
    const verseRefId = await findOrCreateVerseRefId(ctx, userId, ref);
    targetIds.add(verseRefId);
  }

  const existingIds = new Set(existingLinks.map((link) => link.verseRefId));
  for (const link of existingLinks) {
    if (!targetIds.has(link.verseRefId)) {
      await ctx.db.delete(link._id);
    }
  }

  for (const verseRefId of targetIds) {
    if (existingIds.has(verseRefId)) continue;
    await ctx.db.insert("noteInlineVerseLinks", {
      userId,
      noteId,
      verseRefId,
    });
  }
}

/** The newest `limit` notes with these tags. Stops reading once it has them. */
async function newestNotesWithTags(
  ctx: QueryCtx,
  userId: Id<"users">,
  tags: string[],
  matchMode: "any" | "all",
  limit: number,
): Promise<Doc<"notes">[]> {
  const found: Doc<"notes">[] = [];
  let scanned = 0;
  const newestFirst = ctx.db
    .query("notes")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .order("desc");
  for await (const note of newestFirst) {
    scanned += 1;
    if (matchesTagFilters(note.tags, tags, matchMode)) found.push(note);
    if (found.length >= limit || scanned >= MAX_TAG_SCAN) break;
  }
  return found;
}

export const searchWorkspace = query({
  args: {
    query: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    matchMode: v.optional(v.union(v.literal("any"), v.literal("all"))),
    limit: v.optional(v.number()),
  },
  returns: v.array(workspaceSearchResult),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];

    const queryText = args.query?.trim() ?? "";
    const selectedTags = normalizeTags(args.tags ?? []);
    const matchMode = args.matchMode ?? "any";
    const limit = Math.min(
      resolveSearchLimit(args.limit),
      MAX_WORKSPACE_RESULTS,
    );

    if (queryText.length < 2 && selectedTags.length === 0) {
      return [];
    }

    // The tags are checked after the text search, so look past the first
    // `limit` matches: the ones with these tags can come later.
    const notes =
      queryText.length >= 2
        ? (
            await ctx.db
              .query("notes")
              .withSearchIndex("search_content", (search) =>
                search.search("content", queryText).eq("userId", userId),
              )
              .take(selectedTags.length > 0 ? MAX_TAGGED_TEXT_WINDOW : limit)
          )
            .filter((note) =>
              matchesTagFilters(note.tags, selectedTags, matchMode),
            )
            .slice(0, limit)
        : await newestNotesWithTags(
            ctx,
            userId,
            selectedTags,
            matchMode,
            limit,
          );

    const linksByNote = await Promise.all(
      notes.map(async (note) => ({
        noteId: note._id,
        links: await ctx.db
          .query("noteVerseLinks")
          .withIndex("by_userId_noteId", (q) =>
            q.eq("userId", userId).eq("noteId", note._id),
          )
          .collect(),
      })),
    );
    const linksByNoteId = new Map(
      linksByNote.map((entry) => [String(entry.noteId), entry.links] as const),
    );

    const uniqueVerseRefIds = new Set<string>();
    for (const entry of linksByNote) {
      for (const link of entry.links) {
        uniqueVerseRefIds.add(String(link.verseRefId));
      }
    }

    const refs = await Promise.all(
      Array.from(uniqueVerseRefIds).map((verseRefId) =>
        ctx.db.get(verseRefId as Id<"verseRefs">),
      ),
    );
    const refsById = new Map(
      refs
        .filter((ref): ref is Doc<"verseRefs"> =>
          isVerseRefForUser(ref, userId),
        )
        .map((ref) => [String(ref._id), ref] as const),
    );

    return notes.map((note) => {
      const seenRefs = new Set<string>();
      const verseRefs = (linksByNoteId.get(String(note._id)) ?? [])
        .flatMap((link) => {
          const key = String(link.verseRefId);
          if (seenRefs.has(key)) return [];
          seenRefs.add(key);
          const ref = refsById.get(key);
          return ref ? [toVerseRefSummary(ref)] : [];
        })
        .sort(compareVerseRefs);

      return {
        noteId: note._id,
        content: note.content,
        body: note.body ?? null,
        tags: note.tags,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        verseRefs,
        primaryRef: verseRefs[0] ?? null,
      };
    });
  },
});

export const create = mutation({
  args: {
    content: v.optional(v.string()),
    body: v.optional(noteBodyValue),
    tags: v.array(v.string()),
    /** Where the note goes. The Teach card and older open tabs link it after. */
    verseRef: v.optional(verseRefSummaryValue),
    timeZone: v.optional(v.string()),
    ...stampArgValidators,
  },
  returns: v.id("notes"),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    return await insertNote(ctx, userId, args);
  },
});

/** Saves a new note and everything kept in step with it. */
export async function insertNote(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    content?: string;
    body?: NoteBodyInput;
    tags: string[];
    verseRef?: VerseRefSummary;
  } & StampArgs,
): Promise<Id<"notes">> {
  const now = Date.now();
  const tags = normalizeTags(args.tags);
  const content = args.body
    ? noteBodyToPlainText(args.body)
    : (args.content ?? "");

  if (content.trim().length === 0) {
    throw new ConvexError("Note content is required");
  }

  if (args.body) {
    assertValidInlineVerseRefs(args.body);
  }

  const stamp = await stampFor(ctx, userId, {
    timeZone: args.timeZone,
    doneAt: args.doneAt,
    deviceId: args.deviceId,
  });
  const noteId = await ctx.db.insert("notes", {
    userId,
    content,
    ...(args.body ? { body: args.body } : {}),
    tags,
    createdAt: now,
    updatedAt: now,
    localDate: stamp.localDate,
    timeZone: stamp.timeZone,
  });
  const created = await ctx.db.get(noteId);
  if (created) await recordNoteChange(ctx, userId, created, null, tags);
  if (args.verseRef) {
    await replaceNoteLocationLinks(ctx, userId, noteId, args.verseRef);
  }
  await syncInlineVerseLinksForNote(ctx, userId, noteId, args.body);
  await syncUserTagsFromNote(ctx, userId, tags, now);
  return noteId;
}

async function replaceNoteLocationLinks(
  ctx: MutationCtx,
  userId: Id<"users">,
  noteId: Id<"notes">,
  verseRef: {
    book: string;
    chapter: number;
    startVerse: number;
    endVerse: number;
    scope?: "chapter";
  },
) {
  const errorMessage = getVerseRefBoundsErrorMessage(verseRef);
  if (errorMessage) {
    throw new ConvexError(
      `Invalid verse reference "${formatVerseRef(verseRef)}": ${errorMessage}`,
    );
  }

  const verseRefId = await findOrCreateVerseRefId(ctx, userId, verseRef);
  const existing = await ctx.db
    .query("noteVerseLinks")
    .withIndex("by_noteId", (q) => q.eq("noteId", noteId))
    .collect();

  let hasTarget = false;
  for (const link of existing) {
    if (link.userId !== undefined && link.userId !== userId) continue;
    if (link.verseRefId === verseRefId) {
      hasTarget = true;
      continue;
    }
    await ctx.db.delete(link._id);
  }

  if (!hasTarget) {
    await ctx.db.insert("noteVerseLinks", { userId, noteId, verseRefId });
  }
}

export const update = mutation({
  args: {
    id: v.id("notes"),
    content: v.optional(v.string()),
    body: v.optional(noteBodyValue),
    tags: v.optional(v.array(v.string())),
    verseRef: v.optional(verseRefSummaryValue),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const note = await ctx.db.get(args.id);
    if (!note || note.userId !== userId) {
      throw new Error("Note not found or access denied");
    }

    const now = Date.now();
    const patch: {
      content?: string;
      body?: NoteBodyInput;
      tags?: string[];
      updatedAt: number;
    } = {
      updatedAt: now,
    };
    if (args.body !== undefined) {
      const nextContent = noteBodyToPlainText(args.body);
      if (nextContent.trim().length === 0) {
        throw new ConvexError("Note content is required");
      }
      assertValidInlineVerseRefs(args.body);
      patch.body = args.body;
      patch.content = nextContent;
    } else if (args.content !== undefined) {
      if (args.content.trim().length === 0) {
        throw new ConvexError("Note content is required");
      }
      patch.content = args.content;
    }
    if (args.tags !== undefined) {
      patch.tags = normalizeTags(args.tags);
    }

    await ctx.db.patch(args.id, patch);
    if (args.body !== undefined) {
      await syncInlineVerseLinksForNote(ctx, userId, args.id, args.body);
    }
    if (args.verseRef !== undefined) {
      await replaceNoteLocationLinks(ctx, userId, args.id, args.verseRef);
    }

    if (patch.tags) {
      await recordNoteChange(ctx, userId, note, note.tags, patch.tags);
      await syncUserTagsFromNote(ctx, userId, patch.tags, now);
    }
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("notes") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const note = await ctx.db.get(args.id);
    if (!note || note.userId !== userId) {
      throw new Error("Note not found or access denied");
    }
    const links = await ctx.db
      .query("noteVerseLinks")
      .withIndex("by_noteId", (q) => q.eq("noteId", args.id))
      .collect();
    for (const link of links) {
      await ctx.db.delete(link._id);
    }
    const inlineLinks = await ctx.db
      .query("noteInlineVerseLinks")
      .withIndex("by_noteId", (q) => q.eq("noteId", args.id))
      .collect();
    for (const link of inlineLinks) {
      await ctx.db.delete(link._id);
    }
    await ctx.db.delete(args.id);
    await deleteDraftsForNote(ctx, userId, args.id);
    await recordNoteChange(ctx, userId, note, note.tags, null);
    return null;
  },
});
