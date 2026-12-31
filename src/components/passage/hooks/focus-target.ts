import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { FocusTarget } from "./passage-note-editors";

export function createPassageTarget(
  anchorVerse: number,
  startVerse: number,
  endVerse: number,
): FocusTarget {
  return { kind: "passage", anchorVerse, startVerse, endVerse };
}

/** The passage group at an anchor, over every verse its notes cover. */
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
