import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  targetMatchesEditorSlot,
  type EditorSlot,
  type FocusTarget,
} from "./passage-note-editors";
import type { VerseSpan } from "./passage-note-groups";

export function createVerseTarget(verseNumber: number): FocusTarget {
  return { kind: "verse", verseNumber };
}

export function createPassageTarget(
  anchorVerse: number,
  startVerse: number,
  endVerse: number,
): FocusTarget {
  return { kind: "passage", anchorVerse, startVerse, endVerse };
}

export function targetFromVerseRef(ref: VerseRef): FocusTarget {
  if (ref.startVerse === ref.endVerse) {
    return createVerseTarget(ref.startVerse);
  }
  return createPassageTarget(ref.startVerse, ref.startVerse, ref.endVerse);
}

export function targetFromSelection(
  startVerse: number,
  endVerse: number,
  verseToPassageAnchor: Map<number, number>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): FocusTarget {
  if (startVerse === endVerse) {
    const anchorVerse = verseToPassageAnchor.get(startVerse);
    if (anchorVerse === startVerse) {
      return targetAtPassageAnchor(anchorVerse, passageNotesByAnchor);
    }
    return createVerseTarget(startVerse);
  }

  return createPassageTarget(startVerse, startVerse, endVerse);
}

/** The passage group at an anchor, over every verse its notes cover. */
function targetAtPassageAnchor(
  anchorVerse: number,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): FocusTarget {
  const verses = getPassageVersesForAnchor(anchorVerse, passageNotesByAnchor);
  return createPassageTarget(
    anchorVerse,
    Math.min(...verses),
    Math.max(...verses),
  );
}

/**
 * What Focus mode keeps when it turns on: the editor being typed in, else the
 * verses being selected, else what the reader last touched if it is still
 * open, else the first open thing in the chapter.
 */
export function targetToFocus({
  activeEditor,
  selection,
  lastActiveTarget,
  openEditors,
  openVerseKeys,
  openPassageKeys,
  verseToPassageAnchor,
  passageNotesByAnchor,
}: {
  activeEditor: EditorSlot | undefined;
  selection: VerseSpan | null;
  lastActiveTarget: FocusTarget | null;
  openEditors: ReadonlyMap<string, EditorSlot>;
  openVerseKeys: ReadonlySet<number>;
  openPassageKeys: ReadonlySet<number>;
  verseToPassageAnchor: Map<number, number>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
}): FocusTarget | null {
  if (activeEditor) return targetFromVerseRef(activeEditor.verseRef);
  if (selection) {
    return targetFromSelection(
      selection.startVerse,
      selection.endVerse,
      verseToPassageAnchor,
      passageNotesByAnchor,
    );
  }

  const editors = [...openEditors.values()];
  if (lastActiveTarget) {
    const notesOpen =
      lastActiveTarget.kind === "verse"
        ? openVerseKeys.has(lastActiveTarget.verseNumber)
        : openPassageKeys.has(lastActiveTarget.anchorVerse);
    if (
      notesOpen ||
      editors.some((slot) => targetMatchesEditorSlot(lastActiveTarget, slot))
    ) {
      return lastActiveTarget;
    }
  }

  const startOf = (target: FocusTarget) =>
    target.kind === "verse" ? target.verseNumber : target.startVerse;
  const openTargets = [
    ...editors.map((slot) => targetFromVerseRef(slot.verseRef)),
    ...[...openVerseKeys].map(createVerseTarget),
    ...[...openPassageKeys].map((anchor) =>
      targetAtPassageAnchor(anchor, passageNotesByAnchor),
    ),
  ].sort((a, b) => startOf(a) - startOf(b));
  return openTargets[0] ?? null;
}

function getPassageVersesForAnchor(
  anchorVerse: number,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): number[] {
  const passageNotes = passageNotesByAnchor.get(anchorVerse) ?? [];
  if (passageNotes.length === 0) return [anchorVerse];

  const verses = new Set<number>();
  for (const note of passageNotes) {
    for (
      let verse = note.verseRef.startVerse;
      verse <= note.verseRef.endVerse;
      verse += 1
    ) {
      verses.add(verse);
    }
  }
  return Array.from(verses).sort((a, b) => a - b);
}

export function getSelectedVersesForTarget(
  target: FocusTarget,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): Set<number> {
  if (target.kind === "verse") {
    return new Set([target.verseNumber]);
  }

  const verses = getPassageVersesForAnchor(
    target.anchorVerse,
    passageNotesByAnchor,
  );
  if (verses.length === 1 && verses[0] === target.anchorVerse) {
    for (let verse = target.startVerse; verse <= target.endVerse; verse += 1) {
      verses.push(verse);
    }
    verses.shift();
  }
  return new Set(verses);
}

export function areFocusTargetsEqual(
  left: FocusTarget | null,
  right: FocusTarget | null,
): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  if (left.kind !== right.kind) return false;
  if (left.kind === "verse" && right.kind === "verse") {
    return left.verseNumber === right.verseNumber;
  }
  if (left.kind === "passage" && right.kind === "passage") {
    return (
      left.anchorVerse === right.anchorVerse &&
      left.startVerse === right.startVerse &&
      left.endVerse === right.endVerse
    );
  }
  return false;
}
