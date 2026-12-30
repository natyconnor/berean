import { useMemo, useState } from "react";
import type { EsvVerse } from "../../../../shared/esv-api";
import {
  buildVerseItems,
  versesInBlocks,
  type VerseItem,
} from "../passage-verse-items";
import type { PassageNotesInteraction } from "./use-passage-notes-interaction";

/**
 * The rows the reader draws, and the verses that just left an open block and
 * are single rows again.
 */
export function useChapterVerseItems(
  verses: EsvVerse[] | undefined,
  {
    expandedPassageRanges,
    singleVerseNotes,
    passageNotesByAnchor,
    openPassageKeys,
    editingNoteIds,
  }: Pick<
    PassageNotesInteraction,
    | "expandedPassageRanges"
    | "singleVerseNotes"
    | "passageNotesByAnchor"
    | "openPassageKeys"
    | "editingNoteIds"
  >,
  showSectionHeaders: boolean,
): { verseItems: VerseItem[]; reenteringFromGroup: Set<number> } {
  const groupedVerses = useMemo(
    () => versesInBlocks(expandedPassageRanges),
    [expandedPassageRanges],
  );

  const verseItems = useMemo(
    () =>
      buildVerseItems({
        verses: verses ?? [],
        blocks: expandedPassageRanges,
        singleVerseNotes,
        passageNotesByAnchor,
        openPassageKeys,
        editingNoteIds,
        showSectionHeaders,
      }),
    [
      editingNoteIds,
      expandedPassageRanges,
      openPassageKeys,
      passageNotesByAnchor,
      showSectionHeaders,
      singleVerseNotes,
      verses,
    ],
  );

  const [prevGroupedVerses, setPrevGroupedVerses] = useState(groupedVerses);
  const [reenteringFromGroup, setReenteringFromGroup] = useState(
    () => new Set<number>(),
  );
  if (prevGroupedVerses !== groupedVerses) {
    setReenteringFromGroup(
      new Set([...prevGroupedVerses].filter((v) => !groupedVerses.has(v))),
    );
    setPrevGroupedVerses(groupedVerses);
  }

  return { verseItems, reenteringFromGroup };
}
