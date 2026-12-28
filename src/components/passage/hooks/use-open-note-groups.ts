import {
  useCallback,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

import {
  openPassageAnchorsIntersectingRange,
  passageHoverSpanForNotes,
  type NoteWithRef,
} from "@/components/notes/model/note-model";

import {
  noteGroupsInRange,
  noteGroupsToExpand,
  type VerseSpan,
} from "./passage-note-groups";

interface UseOpenNoteGroupsOptions {
  isFocusMode: boolean;
  /** Open the groups in this span once notes load (a search hit). */
  openNotesInRange: VerseSpan | null;
  chapterNotesReady: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  setOpenVerseKeys: Dispatch<SetStateAction<Set<number>>>;
  setOpenPassageKeys: Dispatch<SetStateAction<Set<number>>>;
  closePassageNotes: (anchorVerse: number) => void;
}

interface NoteGroupKeys {
  verses: number[];
  anchors: number[];
}

function withKeys(prev: Set<number>, keys: number[]): Set<number> {
  if (keys.every((key) => prev.has(key))) return prev;
  return new Set([...prev, ...keys]);
}

/**
 * Open many note groups at once: Expand all, a drag across bubbles, a
 * shift-click, or a search hit. Each group opens exactly as a click would open
 * it, so it closes the passages it overlaps, and closes the same way (Collapse,
 * click-away, Esc).
 */
export function useOpenNoteGroups({
  isFocusMode,
  openNotesInRange,
  chapterNotesReady,
  singleVerseNotes,
  passageNotesByAnchor,
  openVerseKeys,
  openPassageKeys,
  setOpenVerseKeys,
  setOpenPassageKeys,
  closePassageNotes,
}: UseOpenNoteGroupsOptions) {
  const allGroups = useMemo(
    () => noteGroupsToExpand(singleVerseNotes, passageNotesByAnchor),
    [passageNotesByAnchor, singleVerseNotes],
  );

  const areAllNotesExpanded =
    allGroups.verses.length + allGroups.anchors.length > 0 &&
    allGroups.verses.every((verse) => openVerseKeys.has(verse)) &&
    allGroups.anchors.every((anchor) => openPassageKeys.has(anchor));

  const addGroups = useCallback(
    ({ verses, anchors }: NoteGroupKeys) => {
      setOpenVerseKeys((prev) => withKeys(prev, verses));
      setOpenPassageKeys((prev) => withKeys(prev, anchors));
    },
    [setOpenPassageKeys, setOpenVerseKeys],
  );

  const openGroups = useCallback(
    ({ verses, anchors }: NoteGroupKeys) => {
      const openOver = (startVerse: number, endVerse: number) =>
        openPassageAnchorsIntersectingRange(
          openPassageKeys,
          startVerse,
          endVerse,
          passageNotesByAnchor,
        );
      for (const anchor of anchors) {
        const span = passageHoverSpanForNotes(
          passageNotesByAnchor.get(anchor) ?? [],
        );
        if (!span || openPassageKeys.has(anchor)) continue;
        openOver(span.startVerse, span.endVerse).forEach(closePassageNotes);
      }
      addGroups({
        anchors,
        // Verse notes inside a passage that is already open stay pills.
        verses: verses.filter((verse) => openOver(verse, verse).length === 0),
      });
    },
    [addGroups, closePassageNotes, openPassageKeys, passageNotesByAnchor],
  );

  // Every other passage closes: it overlaps one of these, or it would show
  // verse notes that open here as pills.
  const expandAllNotes = useCallback(() => {
    for (const anchor of openPassageKeys) {
      if (!allGroups.anchors.includes(anchor)) closePassageNotes(anchor);
    }
    addGroups(allGroups);
  }, [addGroups, allGroups, closePassageNotes, openPassageKeys]);

  // Focus mode shows one group at a time, so a span opens nothing there.
  const openNotesInSpan = useCallback(
    (fromVerse: number, toVerse: number) => {
      if (isFocusMode) return;
      openGroups(
        noteGroupsToExpand(singleVerseNotes, passageNotesByAnchor, {
          startVerse: Math.min(fromVerse, toVerse),
          endVerse: Math.max(fromVerse, toVerse),
        }),
      );
    },
    [isFocusMode, openGroups, passageNotesByAnchor, singleVerseNotes],
  );

  // Open the note groups in a requested span once, after notes load. Done
  // while rendering (not in an effect) so the groups open on the first paint.
  // A span that arrives in focus mode is used up without opening anything.
  const [openedRangeKey, setOpenedRangeKey] = useState<string | null>(null);
  const pendingRangeKey =
    openNotesInRange && chapterNotesReady
      ? `${openNotesInRange.startVerse}-${openNotesInRange.endVerse}`
      : null;
  if (!openNotesInRange && openedRangeKey !== null) {
    // The span is gone, so the same one arriving later is a new request.
    setOpenedRangeKey(null);
  }
  if (
    openNotesInRange &&
    pendingRangeKey !== null &&
    pendingRangeKey !== openedRangeKey
  ) {
    setOpenedRangeKey(pendingRangeKey);
    if (!isFocusMode) {
      openGroups(
        noteGroupsInRange(
          openNotesInRange,
          singleVerseNotes,
          passageNotesByAnchor,
        ),
      );
    }
  }

  return { areAllNotesExpanded, expandAllNotes, openNotesInSpan, openGroups };
}
