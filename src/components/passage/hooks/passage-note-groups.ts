import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { EditorSlot } from "./passage-note-editors";

/*
 * Which note groups are open together, and what an open passage block shows.
 *
 * A verse is in at most one open passage group: opening a group closes the
 * ones it overlaps. Other groups that start inside an open block are pills in
 * it. A verse's notes can open inside the block that holds the verse, one verse
 * at a time.
 */

export interface VerseSpan {
  startVerse: number;
  endVerse: number;
}

/** Verses drawn as one open block. `anchorVerse` is its first verse. */
export interface ExpandedPassageRange extends VerseSpan {
  anchorVerse: number;
}

/** Passage notes sharing a first verse. They open and close together. */
export interface PassageNoteGroup {
  anchorVerse: number;
  notes: NoteWithRef[];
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

export function spanHasVerse(span: VerseSpan, verse: number): boolean {
  return verse >= span.startVerse && verse <= span.endVerse;
}

export function spansOverlap(a: VerseSpan, b: VerseSpan): boolean {
  return a.startVerse <= b.endVerse && a.endVerse >= b.startVerse;
}

/**
 * The blocks to draw for the open passage groups and multi-verse editors, in
 * verse order. Open groups don't overlap each other, but an editor can overlap
 * them. Spans that share a verse become one block, so no verse is drawn twice.
 */
export function expandedPassageBlocks(
  openAnchors: Iterable<number>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
  editors: Iterable<EditorSlot>,
  editingNoteIds: ReadonlySet<Id<"notes">>,
): ExpandedPassageRange[] {
  const spans: VerseSpan[] = [];
  for (const anchor of openAnchors) {
    // A note being edited counts at its editor's span, which may have moved.
    const notes = (passageNotesByAnchor.get(anchor) ?? []).filter(
      (note) => !editingNoteIds.has(note.noteId),
    );
    if (notes.length > 0) spans.push(passageGroupSpan(notes));
  }
  for (const { verseRef } of editors) {
    if (verseRef.startVerse !== verseRef.endVerse) spans.push(verseRef);
  }
  spans.sort((a, b) => a.startVerse - b.startVerse);

  const blocks: ExpandedPassageRange[] = [];
  for (const { startVerse, endVerse } of spans) {
    const last = blocks.at(-1);
    if (last && startVerse <= last.endVerse) {
      last.endVerse = Math.max(last.endVerse, endVerse);
    } else {
      blocks.push({ anchorVerse: startVerse, startVerse, endVerse });
    }
  }
  return blocks;
}

/**
 * The passage groups that start inside a block: notes to show in full, because
 * their group is open or one of them is being edited, and closed groups to show
 * as pills.
 */
export function passageNotesInBlock(
  block: VerseSpan,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
  openAnchors: ReadonlySet<number>,
  editingNoteIds: ReadonlySet<Id<"notes">>,
): { shown: NoteWithRef[]; closed: PassageNoteGroup[] } {
  const shown: NoteWithRef[] = [];
  const closed: PassageNoteGroup[] = [];
  for (let verse = block.startVerse; verse <= block.endVerse; verse += 1) {
    const notes = passageNotesByAnchor.get(verse) ?? [];
    if (notes.length === 0) continue;
    if (
      openAnchors.has(verse) ||
      notes.some((note) => editingNoteIds.has(note.noteId))
    ) {
      shown.push(...notes);
    } else {
      closed.push({ anchorVerse: verse, notes });
    }
  }
  return { shown, closed };
}

/**
 * Anchors of the passage groups to open out of `groups`: each in verse order,
 * skipping any that shares a verse with one already picked.
 */
function anchorsWithoutOverlap(
  groups: Iterable<[anchor: number, notes: NoteWithRef[]]>,
): number[] {
  const picked: number[] = [];
  let lastVerse = -Infinity;
  for (const [anchor, notes] of [...groups].sort(([a], [b]) => a - b)) {
    const { startVerse, endVerse } = passageGroupSpan(notes);
    if (startVerse <= lastVerse) continue;
    picked.push(anchor);
    lastVerse = endVerse;
  }
  return picked;
}

/**
 * Note groups to open when opening many at once (Expand all, or a span the
 * reader dragged across). Every verse group opens. A passage group opens only
 * when no verse inside it has verse notes, since an open passage would show
 * those as pills, and when it overlaps no passage group picked before it.
 */
export function noteGroupsToExpand(
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
  span?: VerseSpan,
): { verses: number[]; anchors: number[] } {
  const verses: number[] = [];
  const versesWithNotes: number[] = [];
  for (const [verse, notes] of singleVerseNotes) {
    if (notes.length === 0) continue;
    versesWithNotes.push(verse);
    if (!span || spanHasVerse(span, verse)) verses.push(verse);
  }
  const anchors = anchorsWithoutOverlap(
    [...passageNotesByAnchor].filter(([, notes]) => {
      if (notes.length === 0) return false;
      const group = passageGroupSpan(notes);
      return (
        (!span || spansOverlap(group, span)) &&
        !versesWithNotes.some((verse) => spanHasVerse(group, verse))
      );
    }),
  );
  return { verses, anchors };
}

/**
 * Verse and passage note groups to open for a span (a search hit): the passage
 * group with a note on exactly that span, else those in it that don't overlap.
 * Verse notes inside an opened passage stay pills.
 */
export function noteGroupsInRange(
  range: VerseSpan,
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): { verses: number[]; anchors: number[] } {
  const verses: number[] = [];
  for (const [verse, notes] of singleVerseNotes) {
    if (notes.length > 0 && spanHasVerse(range, verse)) verses.push(verse);
  }
  // A one-verse span with verse notes is a verse-note hit. Opening a passage
  // over it would show those notes only as a pill.
  if (range.startVerse === range.endVerse && verses.length > 0) {
    return { verses, anchors: [] };
  }
  const exact = passageNotesByAnchor
    .get(range.startVerse)
    ?.some((note) => note.verseRef.endVerse === range.endVerse);
  const anchors = exact
    ? [range.startVerse]
    : anchorsWithoutOverlap(
        [...passageNotesByAnchor].filter(([, notes]) =>
          notes.some((note) => spansOverlap(note.verseRef, range)),
        ),
      );
  const opened = anchors.map((anchor) =>
    passageGroupSpan(passageNotesByAnchor.get(anchor) ?? []),
  );
  return {
    verses: verses.filter(
      (verse) => !opened.some((span) => spanHasVerse(span, verse)),
    ),
    anchors,
  };
}

/**
 * The open verses once `verse` opens too. Inside a block it takes the place of
 * the verse open there, so a passage never shows a stack of verse notes.
 */
export function withVerseOpen(
  openVerses: ReadonlySet<number>,
  verse: number,
  block: VerseSpan | undefined,
): Set<number> {
  const next = block ? versesOutside(openVerses, block) : new Set(openVerses);
  return next.add(verse);
}

/**
 * The verse whose open notes stay open when a passage opens around it: the one
 * opened last, since a passage shows one verse at a time. Empty when none is.
 */
export function verseKeptInPassage(
  openVerses: ReadonlySet<number>,
  span: VerseSpan,
): number[] {
  return [...openVerses].filter((verse) => spanHasVerse(span, verse)).slice(-1);
}

export function versesOutside(
  verses: ReadonlySet<number>,
  span: VerseSpan,
): Set<number> {
  return new Set([...verses].filter((verse) => !spanHasVerse(span, verse)));
}

/** Open editors anchored on any verse of a span, not just its first. */
export function editorsInSpan<T>(
  editorsByAnchor: ReadonlyMap<number, T[]>,
  span: VerseSpan,
): T[] {
  return [...editorsByAnchor].flatMap(([anchor, editors]) =>
    spanHasVerse(span, anchor) ? editors : [],
  );
}
