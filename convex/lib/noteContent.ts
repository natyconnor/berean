import { v, type Infer } from "convex/values";

/** `VerseRefScope` (`shared/verse-ref.ts`) as a validator. */
export const verseRefScopeValue = v.literal("chapter");

export const verseRefValue = v.object({
  book: v.string(),
  chapter: v.number(),
  startVerse: v.number(),
  endVerse: v.number(),
  scope: v.optional(verseRefScopeValue),
});

export const noteBodySegmentValue = v.union(
  v.object({
    type: v.literal("text"),
    text: v.string(),
  }),
  v.object({
    type: v.literal("lineBreak"),
  }),
  v.object({
    type: v.literal("verseRef"),
    label: v.string(),
    ref: verseRefValue,
  }),
  v.object({
    type: v.literal("verseQuote"),
    text: v.string(),
    ref: verseRefValue,
  }),
);

export const noteBodyValue = v.object({
  version: v.literal(1),
  segments: v.array(noteBodySegmentValue),
});

export type VerseRefInput = Infer<typeof verseRefValue>;
export type NoteBodyInput = Infer<typeof noteBodyValue>;

// One implementation of the note-body rules for client and server. The
// server derives the stored `content` (searched and shown as a fallback)
// from these, so it must flatten a body exactly as the editor does, e.g.
// legacy `verseQuote` segments become "> text".
export {
  createPlainTextNoteBody,
  extractVerseRefsFromNoteBody,
  noteBodyToPlainText,
} from "../../src/lib/note-inline-content";
