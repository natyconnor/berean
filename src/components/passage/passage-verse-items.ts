import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { EsvVerseHeading } from "../../../shared/esv-api";
import type { PassageNoteGroup, VerseSpan } from "./hooks/passage-note-groups";

/** What the reader draws, top to bottom: a verse row, or an open block. */
export type VerseItem =
  | {
      kind: "single";
      verseNumber: number;
      text: string;
      heading?: string;
      subheading?: string;
      midHeadings?: EsvVerseHeading[];
      singleNotes: NoteWithRef[];
      passageNotes: NoteWithRef[];
    }
  | {
      kind: "passageGroup";
      anchorVerse: number;
      heading?: string;
      subheading?: string;
      verses: Array<{
        verseNumber: number;
        text: string;
        midHeadings?: EsvVerseHeading[];
      }>;
      /** Passage notes shown in full. */
      passageNotes: NoteWithRef[];
      /** Closed passage groups that start in the block, shown as pills. */
      closedPassageGroups: PassageNoteGroup[];
      singleNotesByVerse: Map<number, NoteWithRef[]>;
    };

/** The first and last verse an item shows. */
export function verseSpanOfItem(item: VerseItem): VerseSpan {
  if (item.kind === "single") {
    return { startVerse: item.verseNumber, endVerse: item.verseNumber };
  }
  return {
    startVerse: item.anchorVerse,
    endVerse: item.verses.at(-1)?.verseNumber ?? item.anchorVerse,
  };
}
