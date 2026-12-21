import type { NoteWithRef } from "@/components/notes/model/note-model";

interface VerseSpan {
  startVerse: number;
  endVerse: number;
}

/** First to last verse covered by a passage group's notes. */
function passageGroupSpan(notes: NoteWithRef[]): VerseSpan {
  let startVerse = Infinity;
  let endVerse = -Infinity;
  for (const note of notes) {
    startVerse = Math.min(startVerse, note.verseRef.startVerse);
    endVerse = Math.max(endVerse, note.verseRef.endVerse);
  }
  return { startVerse, endVerse };
}

/**
 * Note groups to open when opening many at once (Expand all, or a span the
 * reader dragged across). Every verse group opens. A passage group opens only
 * when no verse inside it has verse notes: an open passage shows those notes
 * as a pill, which would hide them.
 */
export function noteGroupsToExpand(
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
  span?: VerseSpan,
): { verses: number[]; anchors: number[] } {
  const inSpan = (startVerse: number, endVerse: number) =>
    !span || (startVerse <= span.endVerse && endVerse >= span.startVerse);
  const verses: number[] = [];
  for (const [verse, notes] of singleVerseNotes) {
    if (notes.length > 0 && inSpan(verse, verse)) verses.push(verse);
  }
  const anchors: number[] = [];
  for (const [anchor, notes] of passageNotesByAnchor) {
    if (notes.length === 0) continue;
    const group = passageGroupSpan(notes);
    if (!inSpan(group.startVerse, group.endVerse)) continue;
    let hasVerseNotes = false;
    for (let v = group.startVerse; v <= group.endVerse; v++) {
      if ((singleVerseNotes.get(v)?.length ?? 0) > 0) {
        hasVerseNotes = true;
        break;
      }
    }
    if (!hasVerseNotes) anchors.push(anchor);
  }
  return { verses, anchors };
}

/** Verse and passage note groups to open for a span (a search hit). */
export function noteGroupsInRange(
  range: { startVerse: number; endVerse: number },
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): { verses: number[]; anchors: number[] } {
  const { startVerse, endVerse } = range;
  const verses: number[] = [];
  for (const [verse, notes] of singleVerseNotes) {
    if (notes.length > 0 && verse >= startVerse && verse <= endVerse) {
      verses.push(verse);
    }
  }
  // A one-verse span with verse notes is a verse-note hit. Opening a passage
  // over it would show those notes only as a pill.
  if (startVerse === endVerse && verses.length > 0) {
    return { verses, anchors: [] };
  }
  const anchors: number[] = [];
  for (const [anchor, notes] of passageNotesByAnchor) {
    const overlaps = notes.some(
      (note) =>
        note.verseRef.startVerse <= endVerse &&
        note.verseRef.endVerse >= startVerse,
    );
    if (overlaps) anchors.push(anchor);
  }
  return { verses, anchors };
}
