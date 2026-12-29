import type { Id } from "../../../../convex/_generated/dataModel";
import type {
  ChapterNoteEntry,
  NoteSummary,
} from "../../../../convex/lib/publicValues";
import type { NoteBody } from "@/lib/note-inline-content";
import { isChapterScopeRef, type VerseRef } from "@/lib/verse-ref-utils";

export interface NoteWithRef {
  noteId: Id<"notes">;
  content: string;
  body?: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  createdAt: number;
}

function toNoteWithRef(
  note: NoteSummary,
  ref: ChapterNoteEntry["verseRef"],
): NoteWithRef {
  return {
    noteId: note._id,
    content: note.content,
    ...(note.body ? { body: note.body } : {}),
    tags: note.tags,
    verseRef: {
      book: ref.book,
      chapter: ref.chapter,
      startVerse: ref.startVerse,
      endVerse: ref.endVerse,
      ...(ref.scope === "chapter" ? { scope: "chapter" as const } : {}),
    },
    createdAt: note.createdAt,
  };
}

function isChapterEntry(entry: ChapterNoteEntry): boolean {
  return isChapterScopeRef(entry.verseRef);
}

/** Notes attached to the whole chapter (scope: "chapter"). */
export function buildChapterScopedNotes(
  chapterNotes: ChapterNoteEntry[] | undefined,
): NoteWithRef[] {
  if (!chapterNotes) return [];
  const notes: NoteWithRef[] = [];
  for (const entry of chapterNotes) {
    if (!isChapterEntry(entry)) continue;
    for (const note of entry.notes) {
      if (!notes.some((n) => n.noteId === note._id)) {
        notes.push(toNoteWithRef(note, entry.verseRef));
      }
    }
  }
  return notes.sort((a, b) => b.createdAt - a.createdAt);
}

/** Notes on verses, by their first verse: one-verse notes, and passage notes. */
export function buildVerseNotes(chapterNotes: ChapterNoteEntry[] | undefined): {
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
} {
  const singleVerseNotes = new Map<number, NoteWithRef[]>();
  const passageNotesByAnchor = new Map<number, NoteWithRef[]>();
  for (const entry of chapterNotes ?? []) {
    if (isChapterEntry(entry)) continue;
    const ref = entry.verseRef;
    const map =
      ref.startVerse === ref.endVerse ? singleVerseNotes : passageNotesByAnchor;
    const existing = map.get(ref.startVerse) ?? [];
    for (const note of entry.notes) {
      if (!existing.some((n) => n.noteId === note._id)) {
        existing.push(toNoteWithRef(note, ref));
      }
    }
    map.set(ref.startVerse, existing);
  }
  return { singleVerseNotes, passageNotesByAnchor };
}

/** Inclusive verse-range overlap. */
export function verseRangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Open saved-passage anchors whose span overlaps `[startVerse, endVerse]`. */
export function openPassageAnchorsIntersectingRange(
  openAnchors: Iterable<number>,
  startVerse: number,
  endVerse: number,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): number[] {
  const anchors: number[] = [];
  for (const anchor of openAnchors) {
    const span = spanOfNotes(passageNotesByAnchor.get(anchor) ?? []) ?? {
      startVerse: anchor,
      endVerse: anchor,
    };
    if (
      verseRangesOverlap(startVerse, endVerse, span.startVerse, span.endVerse)
    ) {
      anchors.push(anchor);
    }
  }
  return anchors;
}

function cloneNotesByVerse(
  source: Map<number, NoteWithRef[]>,
): Map<number, NoteWithRef[]> {
  const clone = new Map<number, NoteWithRef[]>();
  for (const [verse, notes] of source) {
    clone.set(verse, [...notes]);
  }
  return clone;
}

function takeNoteFromVerseMap(
  map: Map<number, NoteWithRef[]>,
  noteId: Id<"notes">,
): NoteWithRef | null {
  for (const [verse, notes] of map) {
    const index = notes.findIndex((note) => note.noteId === noteId);
    if (index === -1) continue;
    const [note] = notes.splice(index, 1);
    if (notes.length === 0) map.delete(verse);
    return note ?? null;
  }
  return null;
}

function addNoteAtVerse(
  map: Map<number, NoteWithRef[]>,
  verse: number,
  note: NoteWithRef,
) {
  const existing = map.get(verse);
  if (!existing) {
    map.set(verse, [note]);
    return;
  }
  const index = existing.findIndex((entry) => entry.noteId === note.noteId);
  if (index === -1) {
    existing.push(note);
    return;
  }
  existing[index] = note;
}

/** Each verse a passage note covers, to that passage's first verse. */
export function verseToPassageAnchorFromPassages(
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): Map<number, number> {
  const map = new Map<number, number>();
  for (const notes of passageNotesByAnchor.values()) {
    for (const note of notes) {
      const ref = note.verseRef;
      if (ref.startVerse === ref.endVerse) continue;
      for (let verse = ref.startVerse; verse <= ref.endVerse; verse += 1) {
        map.set(verse, ref.startVerse);
      }
    }
  }
  return map;
}

/**
 * Relocate notes whose live/optimistic verseRef no longer matches the
 * server-classified single vs passage maps. Used when a saved single is
 * grown into a span (edit overlay or a just-saved `notes.update`).
 */
export function applyNoteLocationOverrides(
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
  verseToPassageAnchor: Map<number, number>,
  overrides: ReadonlyMap<Id<"notes">, VerseRef>,
): {
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  verseToPassageAnchor: Map<number, number>;
} {
  if (overrides.size === 0) {
    return {
      singleVerseNotes,
      passageNotesByAnchor,
      verseToPassageAnchor,
    };
  }

  const nextSingles = cloneNotesByVerse(singleVerseNotes);
  const nextPassages = cloneNotesByVerse(passageNotesByAnchor);

  for (const [noteId, nextRef] of overrides) {
    const existing =
      takeNoteFromVerseMap(nextSingles, noteId) ??
      takeNoteFromVerseMap(nextPassages, noteId);
    if (!existing) continue;

    const relocated: NoteWithRef = {
      ...existing,
      verseRef: nextRef,
    };
    if (nextRef.startVerse === nextRef.endVerse) {
      addNoteAtVerse(nextSingles, nextRef.startVerse, relocated);
    } else {
      addNoteAtVerse(nextPassages, nextRef.startVerse, relocated);
    }
  }

  return {
    singleVerseNotes: nextSingles,
    passageNotesByAnchor: nextPassages,
    verseToPassageAnchor: verseToPassageAnchorFromPassages(nextPassages),
  };
}

/** First to last verse these notes cover, or null for no notes. */
export function spanOfNotes(
  notes: NoteWithRef[],
  overrides?: ReadonlyMap<Id<"notes">, { verseRef: VerseRef }>,
): { startVerse: number; endVerse: number } | null {
  if (notes.length === 0) return null;
  let startVerse = Infinity;
  let endVerse = -Infinity;
  for (const note of notes) {
    const ref = overrides?.get(note.noteId)?.verseRef ?? note.verseRef;
    startVerse = Math.min(startVerse, ref.startVerse);
    endVerse = Math.max(endVerse, ref.endVerse);
  }
  return { startVerse, endVerse };
}

export function chapterScopeVerseRef(book: string, chapter: number): VerseRef {
  return {
    book,
    chapter,
    startVerse: 1,
    endVerse: 1,
    scope: "chapter",
  };
}
