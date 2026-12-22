import {
  useCallback,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from "react";

import type { NoteWithRef } from "@/components/notes/model/note-model";

import { noteGroupsToExpand } from "./passage-note-groups";

interface UseOpenNoteGroupsOptions {
  isFocusMode: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  setOpenVerseKeys: Dispatch<SetStateAction<Set<number>>>;
  setOpenPassageKeys: Dispatch<SetStateAction<Set<number>>>;
}

function withKeys(prev: Set<number>, keys: number[]): Set<number> {
  if (keys.every((key) => prev.has(key))) return prev;
  return new Set([...prev, ...keys]);
}

/**
 * Open many note groups at once: Expand all, a drag across bubbles, or a
 * shift-click. Each group opens exactly as a click would open it, so it closes
 * the same way (Collapse, click-away, Esc).
 */
export function useOpenNoteGroups({
  isFocusMode,
  singleVerseNotes,
  passageNotesByAnchor,
  openVerseKeys,
  openPassageKeys,
  setOpenVerseKeys,
  setOpenPassageKeys,
}: UseOpenNoteGroupsOptions) {
  const allGroups = useMemo(
    () => noteGroupsToExpand(singleVerseNotes, passageNotesByAnchor),
    [passageNotesByAnchor, singleVerseNotes],
  );

  const areAllNotesExpanded =
    allGroups.verses.length + allGroups.anchors.length > 0 &&
    allGroups.verses.every((verse) => openVerseKeys.has(verse)) &&
    allGroups.anchors.every((anchor) => openPassageKeys.has(anchor));

  const openGroups = useCallback(
    (groups: { verses: number[]; anchors: number[] }) => {
      setOpenVerseKeys((prev) => withKeys(prev, groups.verses));
      setOpenPassageKeys((prev) => withKeys(prev, groups.anchors));
    },
    [setOpenPassageKeys, setOpenVerseKeys],
  );

  const expandAllNotes = useCallback(
    () => openGroups(allGroups),
    [allGroups, openGroups],
  );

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

  return { areAllNotesExpanded, expandAllNotes, openNotesInSpan };
}
