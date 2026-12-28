import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { FocusTarget } from "./passage-note-editors";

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
      const verses = getPassageVersesForAnchor(
        anchorVerse,
        passageNotesByAnchor,
      );
      return createPassageTarget(
        anchorVerse,
        Math.min(...verses),
        Math.max(...verses),
      );
    }
    return createVerseTarget(startVerse);
  }

  return createPassageTarget(startVerse, startVerse, endVerse);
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
