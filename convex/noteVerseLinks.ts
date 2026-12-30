import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getCurrentUserIdOrNull } from "./lib/auth";
import {
  chapterNoteEntryValue,
  type NoteSummary,
  type VerseRefSummary,
} from "./lib/publicValues";

function isNote(doc: unknown): doc is Doc<"notes"> {
  return (
    doc !== null &&
    typeof doc === "object" &&
    "content" in doc &&
    "tags" in doc &&
    "createdAt" in doc
  );
}

function toNoteSummary(note: Doc<"notes">): NoteSummary {
  return {
    _id: note._id,
    content: note.content,
    ...(note.body ? { body: note.body } : {}),
    tags: note.tags,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

export function toVerseRefSummary(ref: Doc<"verseRefs">): VerseRefSummary {
  return {
    book: ref.book,
    chapter: ref.chapter,
    startVerse: ref.startVerse,
    endVerse: ref.endVerse,
    ...(ref.scope === "chapter" ? { scope: "chapter" as const } : {}),
  };
}

export const getNotesForChapter = query({
  args: { book: v.string(), chapter: v.number() },
  returns: v.array(chapterNoteEntryValue),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return [];
    const verseRefs = await ctx.db
      .query("verseRefs")
      .withIndex("by_userId_book_chapter", (q) =>
        q
          .eq("userId", userId)
          .eq("book", args.book)
          .eq("chapter", args.chapter),
      )
      .collect();

    const linksByVerseRef = await Promise.all(
      verseRefs.map(async (ref) => ({
        ref,
        links: await ctx.db
          .query("noteVerseLinks")
          .withIndex("by_userId_verseRefId", (q) =>
            q.eq("userId", userId).eq("verseRefId", ref._id),
          )
          .collect(),
      })),
    );

    const uniqueNoteIds = new Set<string>();
    for (const entry of linksByVerseRef) {
      for (const link of entry.links) {
        uniqueNoteIds.add(String(link.noteId));
      }
    }

    const rawNotes = await Promise.all(
      Array.from(uniqueNoteIds).map((noteId) =>
        ctx.db.get(noteId as Id<"notes">),
      ),
    );
    const notesById = new Map(
      rawNotes.filter(isNote).map((note) => [String(note._id), note] as const),
    );

    return linksByVerseRef.flatMap(({ ref, links }) => {
      const notes = links.flatMap((link) => {
        const note = notesById.get(String(link.noteId));
        return note ? [toNoteSummary(note)] : [];
      });
      return notes.length > 0
        ? [
            {
              verseRef: toVerseRefSummary(ref),
              notes,
            },
          ]
        : [];
    });
  },
});
