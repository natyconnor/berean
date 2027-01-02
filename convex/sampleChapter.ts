import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  type MutationCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { isSampleEsvQuery } from "../shared/sample-chapter";
import { getVerseRefBoundsErrorMessage } from "../shared/verse-ref-validation";
import { fetchPassage } from "./esv";
import { getCurrentUserId } from "./lib/auth";
import { stampFor } from "./lib/dayStamp";
import { noteBodyToPlainText, noteBodyValue } from "./lib/noteContent";
import {
  esvChapterDataValue,
  verseRefSummaryValue,
  type EsvChapterData,
  type VerseRefSummary,
} from "./lib/publicValues";
import { heartSpanIfAbsent } from "./lib/savedVerses";
import { findVerseRefId } from "./lib/verseRefs";
import { insertNote } from "./notes";

/*
 * The sample chapter people can try without an account. What they write there
 * stays in their browser (`src/components/sample/sample-work.ts`) until they
 * sign in; then `bringOverWork` saves it to the account.
 */

const TEXT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const savedText = internalQuery({
  args: { query: v.string() },
  returns: v.union(
    v.object({ data: esvChapterDataValue, fetchedAt: v.number() }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("sampleChapterTexts")
      .withIndex("by_query", (q) => q.eq("query", args.query))
      .first();
    return row ? { data: row.data, fetchedAt: row.fetchedAt } : null;
  },
});

export const saveText = internalMutation({
  args: { query: v.string(), data: esvChapterDataValue },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = { ...args, fetchedAt: Date.now() };
    const existing = await ctx.db
      .query("sampleChapterTexts")
      .withIndex("by_query", (q) => q.eq("query", args.query))
      .first();
    if (existing) await ctx.db.replace(existing._id, row);
    else await ctx.db.insert("sampleChapterTexts", row);
    return null;
  },
});

/**
 * ESV text for the sample, with no sign-in. It only ever gives out the
 * sample's own chapters, and asks the ESV API about once a day for each, so
 * visitors can't use up the requests that signed-in readers need.
 */
export const getText = action({
  args: { query: v.string() },
  returns: esvChapterDataValue,
  handler: async (ctx, args): Promise<EsvChapterData> => {
    const { query } = args;
    if (!isSampleEsvQuery(query)) {
      throw new ConvexError("Sign in to read other chapters.");
    }
    const saved = await ctx.runQuery(internal.sampleChapter.savedText, {
      query,
    });
    if (saved && Date.now() - saved.fetchedAt < TEXT_MAX_AGE_MS) {
      return saved.data;
    }
    const apiKey = process.env.ESV_API_KEY;
    try {
      if (!apiKey) throw new Error("ESV_API_KEY not configured");
      const data = await fetchPassage(apiKey, query);
      await ctx.runMutation(internal.sampleChapter.saveText, { query, data });
      return data;
    } catch (error) {
      if (saved) return saved.data;
      throw error;
    }
  },
});

/** The user's note on this verse with exactly this text, if there is one. */
async function findSameNote(
  ctx: MutationCtx,
  userId: Id<"users">,
  verseRef: VerseRefSummary,
  content: string,
): Promise<Id<"notes"> | null> {
  const verseRefId = await findVerseRefId(ctx, userId, verseRef);
  if (!verseRefId) return null;
  const links = await ctx.db
    .query("noteVerseLinks")
    .withIndex("by_userId_verseRefId", (q) =>
      q.eq("userId", userId).eq("verseRefId", verseRefId),
    )
    .collect();
  for (const link of links) {
    const note = await ctx.db.get(link.noteId);
    if (note?.content === content) return note._id;
  }
  return null;
}

/**
 * Saves what someone wrote in the sample before they signed in. Anything the
 * account already has is left alone, so sending the same work twice (the
 * answer was lost, or two tabs sent it) changes nothing. Returns each note's
 * id, in the order they were sent.
 */
export const bringOverWork = mutation({
  args: {
    notes: v.array(
      v.object({
        body: noteBodyValue,
        tags: v.array(v.string()),
        verseRef: verseRefSummaryValue,
      }),
    ),
    highlights: v.array(
      v.object({
        book: v.string(),
        chapter: v.number(),
        verse: v.number(),
        startOffset: v.number(),
        endOffset: v.number(),
        color: v.string(),
      }),
    ),
    hearts: v.array(
      v.object({
        book: v.string(),
        chapter: v.number(),
        startVerse: v.number(),
        endVerse: v.number(),
      }),
    ),
    timeZone: v.optional(v.string()),
  },
  returns: v.array(v.id("notes")),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();

    const noteIds: Id<"notes">[] = [];
    for (const note of args.notes) {
      const same = await findSameNote(
        ctx,
        userId,
        note.verseRef,
        noteBodyToPlainText(note.body),
      );
      noteIds.push(
        same ??
          (await insertNote(ctx, userId, { ...note, timeZone: args.timeZone })),
      );
    }

    for (const heart of args.hearts) {
      const boundsError = getVerseRefBoundsErrorMessage(heart);
      if (boundsError) throw new ConvexError(boundsError);
      await heartSpanIfAbsent(ctx, userId, heart, now);
    }

    const stamp = await stampFor(ctx, userId, { timeZone: args.timeZone });
    const highlightKey = (row: (typeof args.highlights)[number]) =>
      [row.verse, row.startOffset, row.endOffset, row.color].join("|");
    const savedByChapter = new Map<string, Set<string>>();
    for (const highlight of args.highlights) {
      const { book, chapter } = highlight;
      const chapterKey = `${book}|${chapter}`;
      let saved = savedByChapter.get(chapterKey);
      if (!saved) {
        const rows = await ctx.db
          .query("highlights")
          .withIndex("by_userId_book_chapter", (q) =>
            q.eq("userId", userId).eq("book", book).eq("chapter", chapter),
          )
          .collect();
        saved = new Set(rows.map(highlightKey));
        savedByChapter.set(chapterKey, saved);
      }
      const key = highlightKey(highlight);
      if (saved.has(key)) continue;
      saved.add(key);
      await ctx.db.insert("highlights", {
        userId,
        ...highlight,
        createdAt: now,
        ...stamp,
      });
    }
    return noteIds;
  },
});
