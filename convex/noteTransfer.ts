import { mutation, query, type MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";

import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import {
  exportableLinkedNoteValue,
  type ExportableLinkedNote,
} from "./lib/publicValues";
import {
  createPlainTextNoteBody,
  noteBodyToPlainText,
} from "./lib/noteContent";
import { recordNoteChange } from "./lib/onboarding";
import { syncUserTagsFromNote } from "./lib/tags";
import { findOrCreateVerseRefId } from "./lib/verseRefs";
import { normalizeTags } from "../src/lib/tag-utils";

export const importedNoteInput = v.object({
  book: v.string(),
  chapter: v.number(),
  verse: v.number(),
  content: v.string(),
  tags: v.array(v.string()),
});

export const listExportableNotes = query({
  args: {},
  returns: v.array(exportableLinkedNoteValue),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];

    const links = await ctx.db
      .query("noteVerseLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();

    const exported: ExportableLinkedNote[] = [];

    for (const link of links) {
      const [note, verseRef] = await Promise.all([
        ctx.db.get(link.noteId),
        ctx.db.get(link.verseRefId),
      ]);

      if (!note || note.userId !== userId) continue;
      if (!verseRef || verseRef.userId !== userId) continue;

      exported.push({
        noteId: note._id,
        content: note.content,
        tags: note.tags,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
        verseRef: {
          book: verseRef.book,
          chapter: verseRef.chapter,
          startVerse: verseRef.startVerse,
          endVerse: verseRef.endVerse,
          ...(verseRef.scope === "chapter"
            ? { scope: "chapter" as const }
            : {}),
        },
      });
    }

    return exported.sort((a, b) => {
      const byBook = a.verseRef.book.localeCompare(b.verseRef.book);
      if (byBook !== 0) return byBook;
      if (a.verseRef.chapter !== b.verseRef.chapter) {
        return a.verseRef.chapter - b.verseRef.chapter;
      }
      const aChapter = a.verseRef.scope === "chapter" ? 0 : 1;
      const bChapter = b.verseRef.scope === "chapter" ? 0 : 1;
      if (aChapter !== bChapter) return aChapter - bChapter;
      if (a.verseRef.startVerse !== b.verseRef.startVerse) {
        return a.verseRef.startVerse - b.verseRef.startVerse;
      }
      if (a.verseRef.endVerse !== b.verseRef.endVerse) {
        return a.verseRef.endVerse - b.verseRef.endVerse;
      }
      return a.createdAt - b.createdAt;
    });
  },
});

/**
 * What makes an imported note a duplicate: the same text on the same starting
 * verse. A workbook has one row per verse, so export writes a range or
 * whole-chapter note on its first verse.
 */
function importKey(
  ref: { book: string; chapter: number },
  startVerse: number,
  content: string,
): string {
  return JSON.stringify([ref.book, ref.chapter, startVerse, content]);
}

/** Import keys of the user's saved notes whose text is in `contents`. */
async function loadSavedImportKeys(
  ctx: MutationCtx,
  userId: Id<"users">,
  contents: ReadonlySet<string>,
): Promise<Set<string>> {
  const notes = await ctx.db
    .query("notes")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();
  const keys = new Set<string>();
  for (const note of notes) {
    const content = note.content.replace(/\r\n/g, "\n");
    if (!contents.has(content)) continue;
    const links = await ctx.db
      .query("noteVerseLinks")
      .withIndex("by_userId_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", note._id),
      )
      .collect();
    for (const link of links) {
      const ref = await ctx.db.get(link.verseRefId);
      if (!ref || ref.userId !== userId) continue;
      keys.add(importKey(ref, ref.startVerse, content));
    }
  }
  return keys;
}

/** Import notes, skipping blank ones and ones already on the same verse. */
export const importNotesBatch = mutation({
  args: {
    notes: v.array(importedNoteInput),
  },
  returns: v.object({
    importedCount: v.number(),
    duplicateCount: v.number(),
  }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();
    const incoming = args.notes
      .map((note) => {
        const body = createPlainTextNoteBody(note.content);
        return { ...note, body, content: noteBodyToPlainText(body) };
      })
      .filter((note) => note.content.trim().length > 0);
    const seenKeys = await loadSavedImportKeys(
      ctx,
      userId,
      new Set(incoming.map((note) => note.content)),
    );

    let importedCount = 0;
    let duplicateCount = 0;
    for (const importedNote of incoming) {
      const { body, content } = importedNote;
      const key = importKey(importedNote, importedNote.verse, content);
      if (seenKeys.has(key)) {
        duplicateCount += 1;
        continue;
      }
      const tags = normalizeTags(importedNote.tags);

      const noteId = await ctx.db.insert("notes", {
        userId,
        content,
        body,
        tags,
        createdAt: now,
        updatedAt: now,
      });
      const created = await ctx.db.get(noteId);
      if (created) await recordNoteChange(ctx, userId, created, null, tags);

      const verseRefId = await findOrCreateVerseRefId(ctx, userId, {
        book: importedNote.book,
        chapter: importedNote.chapter,
        startVerse: importedNote.verse,
        endVerse: importedNote.verse,
      });

      const existingLink = await ctx.db
        .query("noteVerseLinks")
        .withIndex("by_userId_noteId_verseRefId", (q) =>
          q
            .eq("userId", userId)
            .eq("noteId", noteId)
            .eq("verseRefId", verseRefId),
        )
        .unique();

      if (!existingLink) {
        await ctx.db.insert("noteVerseLinks", {
          userId,
          noteId,
          verseRefId,
        });
      }

      await syncUserTagsFromNote(ctx, userId, tags, now);
      seenKeys.add(key);
      importedCount += 1;
    }

    return { importedCount, duplicateCount };
  },
});
