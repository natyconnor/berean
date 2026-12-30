import { useCallback, useMemo, useState } from "react";

import {
  openPassageAnchorsIntersectingRange,
  type NoteWithRef,
} from "@/components/notes/model/note-model";
import type { VerseRef } from "@/lib/verse-ref-utils";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  createPassageTarget,
  getSelectedVersesForTarget,
} from "./focus-target";
import type { FocusTarget } from "./passage-note-editors";
import {
  expandedPassageBlocks,
  spanHasVerse,
  versesOutside,
  type VerseSpan,
} from "./passage-note-groups";
import type { NoteEditors } from "./use-note-editors";
import { useOpenNoteGroups } from "./use-open-note-groups";

export type NoteVisibility = ReturnType<typeof useNoteVisibility>;

/**
 * Which note groups are open and which verses are selected with them. The
 * groups that open and close together are in passage-note-groups.ts.
 */
export function useNoteVisibility({
  isFocusMode,
  openNotesInRange,
  chapterNotesReady,
  singleVerseNotes,
  passageNotesByAnchor,
  noteEditors,
}: {
  isFocusMode: boolean;
  openNotesInRange: VerseSpan | null;
  chapterNotesReady: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  noteEditors: NoteEditors;
}) {
  const { openEditors, editingNoteIds, draftCoveredVerses } = noteEditors;
  const [viewSelectedVerses, setViewSelectedVerses] = useState<Set<number>>(
    new Set(),
  );
  const [openVerseKeys, setOpenVerseKeys] = useState<Set<number>>(new Set());
  const [openPassageKeys, setOpenPassageKeys] = useState<Set<number>>(
    new Set(),
  );
  const [isPassageSelection, setIsPassageSelection] = useState(false);

  const selectedVerses = useMemo(() => {
    if (draftCoveredVerses.size === 0) return viewSelectedVerses;
    if (viewSelectedVerses.size === 0) return draftCoveredVerses;
    return new Set([...viewSelectedVerses, ...draftCoveredVerses]);
  }, [draftCoveredVerses, viewSelectedVerses]);

  const expandedPassageRanges = useMemo(
    () =>
      expandedPassageBlocks(
        openPassageKeys,
        passageNotesByAnchor,
        openEditors.values(),
        editingNoteIds,
      ),
    [openPassageKeys, passageNotesByAnchor, openEditors, editingNoteIds],
  );

  /** The open block a verse is drawn in, if any. */
  const blockAt = useCallback(
    (verse: number) =>
      expandedPassageRanges.find((block) => spanHasVerse(block, verse)),
    [expandedPassageRanges],
  );

  const getSelectedVersesForPassageAnchor = useCallback(
    (anchorVerse: number) =>
      getSelectedVersesForTarget(
        createPassageTarget(anchorVerse, anchorVerse, anchorVerse),
        passageNotesByAnchor,
      ),
    [passageNotesByAnchor],
  );

  /** Close every note group and clear the selection. Editors stay open. */
  const closeAllNotes = useCallback(() => {
    setOpenVerseKeys(new Set());
    setOpenPassageKeys(new Set());
    setViewSelectedVerses(new Set());
    setIsPassageSelection(false);
  }, []);

  /** Collapse on an open block: closes every note open in it, but no editor. */
  const closeNotesInSpan = useCallback((span: VerseSpan) => {
    setOpenPassageKeys((prev) => versesOutside(prev, span));
    setOpenVerseKeys((prev) => versesOutside(prev, span));
    setViewSelectedVerses((prev) => versesOutside(prev, span));
  }, []);

  const closePassageNotes = useCallback(
    (anchorVerse: number) => {
      const span = {
        startVerse: anchorVerse,
        endVerse: Math.max(...getSelectedVersesForPassageAnchor(anchorVerse)),
      };
      setOpenPassageKeys((prev) => {
        const next = new Set(prev);
        next.delete(anchorVerse);
        return next;
      });
      setOpenVerseKeys((prev) => versesOutside(prev, span));
      setViewSelectedVerses((prev) => versesOutside(prev, span));
    },
    [getSelectedVersesForPassageAnchor],
  );

  const closeVerseNotes = useCallback(
    (verseNumber: number) => {
      const verse = { startVerse: verseNumber, endVerse: verseNumber };
      setOpenVerseKeys((prev) => versesOutside(prev, verse));
      // Inside an open block the verse stays selected with the rest of it.
      if (blockAt(verseNumber)) return;
      setViewSelectedVerses((prev) => versesOutside(prev, verse));
    },
    [blockAt],
  );

  const closePassagesIntersectingRange = useCallback(
    (startVerse: number, endVerse: number, excludeNoteId?: Id<"notes">) => {
      const anchors = openPassageAnchorsIntersectingRange(
        openPassageKeys,
        startVerse,
        endVerse,
        passageNotesByAnchor,
      );
      for (const anchor of anchors) {
        if (excludeNoteId) {
          const notes = passageNotesByAnchor.get(anchor) ?? [];
          if (notes.some((note) => note.noteId === excludeNoteId)) continue;
        }
        closePassageNotes(anchor);
      }
    },
    [closePassageNotes, openPassageKeys, passageNotesByAnchor],
  );

  const { areAllNotesExpanded, expandAllNotes, openNotesInSpan, openGroups } =
    useOpenNoteGroups({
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
    });

  /** Opens `nextRef` for an editor that moved there, and closes `oldRef`. */
  const showEditorAtRange = useCallback(
    (
      editedNoteId: Id<"notes"> | undefined,
      oldRef: VerseRef,
      nextRef: VerseRef,
    ) => {
      const nextIsRange = nextRef.startVerse !== nextRef.endVerse;
      setIsPassageSelection(nextIsRange);
      setViewSelectedVerses((prev) => {
        const next = versesOutside(prev, oldRef);
        for (
          let verse = nextRef.startVerse;
          verse <= nextRef.endVerse;
          verse += 1
        ) {
          next.add(verse);
        }
        return next;
      });
      if (editedNoteId) {
        const oldStart = oldRef.startVerse;
        setOpenVerseKeys((prev) => {
          const next = new Set(prev);
          next.delete(oldStart);
          if (!nextIsRange) next.add(nextRef.startVerse);
          return next;
        });
        setOpenPassageKeys((prev) => {
          const next = new Set(prev);
          next.delete(oldStart);
          if (nextIsRange) next.add(nextRef.startVerse);
          return next;
        });
      }
      if (nextIsRange) {
        closePassagesIntersectingRange(
          nextRef.startVerse,
          nextRef.endVerse,
          editedNoteId,
        );
      }
    },
    [closePassagesIntersectingRange],
  );

  /** Deselects a cancelled draft's verses, except those of notes still open. */
  const clearCancelledDraftSelection = useCallback(
    (verseRef: VerseRef) => {
      setIsPassageSelection(false);
      setViewSelectedVerses((prev) => {
        if (prev.size === 0) return prev;

        const next = versesOutside(prev, verseRef);

        if (
          verseRef.startVerse === verseRef.endVerse &&
          openVerseKeys.has(verseRef.startVerse) &&
          (singleVerseNotes.get(verseRef.startVerse)?.length ?? 0) > 0
        ) {
          next.add(verseRef.startVerse);
        }

        for (const anchor of openPassageKeys) {
          const passageVerses = getSelectedVersesForPassageAnchor(anchor);
          const hadExplicitSelection = Array.from(passageVerses).some((verse) =>
            prev.has(verse),
          );
          if (!hadExplicitSelection) continue;
          for (const verse of passageVerses) {
            next.add(verse);
          }
        }

        return next;
      });
    },
    [
      getSelectedVersesForPassageAnchor,
      openPassageKeys,
      openVerseKeys,
      singleVerseNotes,
    ],
  );

  /** Focus mode turning on: closes everything but `target`. */
  const showOnlyTarget = useCallback(
    (target: FocusTarget) => {
      if (target.kind === "verse") {
        setOpenVerseKeys(new Set([target.verseNumber]));
        setOpenPassageKeys(new Set());
        setViewSelectedVerses(new Set([target.verseNumber]));
        setIsPassageSelection(false);
        return;
      }

      // A verse open inside the passage stays open in it.
      setOpenVerseKeys(
        (prev) => new Set([...prev].filter((v) => spanHasVerse(target, v))),
      );
      setOpenPassageKeys(new Set([target.anchorVerse]));
      setViewSelectedVerses(
        getSelectedVersesForTarget(target, passageNotesByAnchor),
      );
      setIsPassageSelection(true);
    },
    [passageNotesByAnchor],
  );

  return {
    viewSelectedVerses,
    setViewSelectedVerses,
    selectedVerses,
    openVerseKeys,
    setOpenVerseKeys,
    openPassageKeys,
    setOpenPassageKeys,
    isPassageSelection,
    setIsPassageSelection,
    expandedPassageRanges,
    areAllNotesExpanded,
    blockAt,
    getSelectedVersesForPassageAnchor,
    closeAllNotes,
    closeNotesInSpan,
    closePassageNotes,
    closeVerseNotes,
    closePassagesIntersectingRange,
    expandAllNotes,
    openNotesInSpan,
    openGroups,
    showEditorAtRange,
    clearCancelledDraftSelection,
    showOnlyTarget,
  };
}
