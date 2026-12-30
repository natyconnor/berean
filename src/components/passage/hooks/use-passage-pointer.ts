import { useCallback, useState } from "react";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import { useVerseSelection } from "@/hooks/use-verse-selection";
import {
  createPassageTarget,
  createVerseTarget,
  targetFromSelection,
} from "./focus-target";
import {
  spanHasVerse,
  verseKeptInPassage,
  versesOutside,
  withVerseOpen,
  type VerseSpan,
} from "./passage-note-groups";
import type { ActiveTarget } from "./use-active-target";
import type { NoteEditors } from "./use-note-editors";
import type { NoteVisibility } from "./use-note-visibility";

/**
 * What the pointer does on verses and note bubbles: hovering a bubble, opening
 * its notes, and clicking or dragging across verses to open or start a note.
 */
export function usePassagePointer({
  book,
  chapter,
  isFocusMode,
  singleVerseNotes,
  passageNotesByAnchor,
  verseToPassageAnchor,
  activeTarget,
  noteEditors,
  visibility,
  skipNextOutsideClick,
}: {
  book: string;
  chapter: number;
  isFocusMode: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  verseToPassageAnchor: Map<number, number>;
  activeTarget: ActiveTarget;
  noteEditors: NoteEditors;
  visibility: NoteVisibility;
  skipNextOutsideClick: () => void;
}) {
  const { clearActiveEditorFocus, markTargetActive } = activeTarget;
  const { addNewDraft } = noteEditors;
  const {
    selectedVerses,
    openVerseKeys,
    openPassageKeys,
    setViewSelectedVerses,
    setOpenVerseKeys,
    setOpenPassageKeys,
    setIsPassageSelection,
    blockAt,
    getSelectedVersesForPassageAnchor,
    closePassagesIntersectingRange,
  } = visibility;

  // --- Hover ---

  const [hoveredSingleBubble, setHoveredSingleBubble] = useState<number | null>(
    null,
  );
  const [hoveredPassageBubble, setHoveredPassageBubble] = useState<
    number | null
  >(null);
  const handleSingleBubbleMouseLeave = useCallback(() => {
    setHoveredSingleBubble(null);
  }, []);
  const handlePassageBubbleMouseLeave = useCallback(() => {
    setHoveredPassageBubble(null);
  }, []);

  // --- Clicking or dragging across verses ---

  const handleSelectionComplete = useCallback(
    ({ startVerse, endVerse }: VerseSpan) => {
      clearActiveEditorFocus();
      markTargetActive(
        targetFromSelection(
          startVerse,
          endVerse,
          verseToPassageAnchor,
          passageNotesByAnchor,
        ),
      );

      if (startVerse === endVerse) {
        const verseNumber = startVerse;
        const singleNotes = singleVerseNotes.get(verseNumber) ?? [];

        setIsPassageSelection(false);

        if (singleNotes.length > 0) {
          if (isFocusMode) {
            setOpenVerseKeys(new Set([verseNumber]));
            setOpenPassageKeys(new Set());
            setViewSelectedVerses(new Set([verseNumber]));
          } else {
            setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
            setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
          }
        } else {
          if (isFocusMode) {
            setOpenVerseKeys(new Set());
            setOpenPassageKeys(new Set());
          }
          addNewDraft({ book, chapter, startVerse, endVerse });
          setViewSelectedVerses(
            isFocusMode
              ? new Set([verseNumber])
              : (prev) => new Set(prev).add(verseNumber),
          );
        }
        return;
      }

      if (isFocusMode) {
        setOpenVerseKeys(new Set());
        setOpenPassageKeys(new Set());
      }
      addNewDraft({ book, chapter, startVerse, endVerse });
      setIsPassageSelection(true);
      closePassagesIntersectingRange(startVerse, endVerse);
    },
    [
      addNewDraft,
      book,
      chapter,
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      isFocusMode,
      markTargetActive,
      passageNotesByAnchor,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
      singleVerseNotes,
      verseToPassageAnchor,
    ],
  );

  const {
    selectionStart,
    selectionEnd,
    isDragging,
    isInSelection,
    handleMouseDown,
    handleMouseEnter,
    handleMouseUp: selectionHandleMouseUp,
    clearSelection,
  } = useVerseSelection(handleSelectionComplete);

  const handleVerseMouseDown = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      markTargetActive(createVerseTarget(verseNumber));
      if (selectedVerses.has(verseNumber)) return;
      handleMouseDown(verseNumber);
    },
    [clearActiveEditorFocus, handleMouseDown, markTargetActive, selectedVerses],
  );

  const handleMouseUp = useCallback(() => {
    const didCompleteSelection = selectionHandleMouseUp();
    if (didCompleteSelection) skipNextOutsideClick();
  }, [selectionHandleMouseUp, skipNextOutsideClick]);

  // --- Opening a note bubble ---

  const openVerseNotes = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      const block = blockAt(verseNumber);
      if (block) {
        // The block stays open around the verse, and Focus mode keeps it.
        const anchor =
          [...openPassageKeys].find((key) => spanHasVerse(block, key)) ??
          block.anchorVerse;
        markTargetActive(
          createPassageTarget(anchor, block.startVerse, block.endVerse),
        );
        setOpenVerseKeys((prev) => withVerseOpen(prev, verseNumber, block));
        return;
      }
      markTargetActive(createVerseTarget(verseNumber));
      if (isFocusMode) {
        setOpenVerseKeys(new Set([verseNumber]));
        setOpenPassageKeys(new Set());
        setViewSelectedVerses(new Set([verseNumber]));
      } else {
        setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
        setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
      }
      setIsPassageSelection(false);
    },
    [
      blockAt,
      clearActiveEditorFocus,
      isFocusMode,
      markTargetActive,
      openPassageKeys,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
    ],
  );

  const openPassageNotes = useCallback(
    (verseNumber: number) => {
      const passageVerses = getSelectedVersesForPassageAnchor(verseNumber);
      const span = {
        startVerse: verseNumber,
        endVerse: Math.max(...passageVerses),
      };
      // Read first: closing an overlapping passage closes its verse notes too.
      const keptVerse = verseKeptInPassage(openVerseKeys, span);
      clearActiveEditorFocus();
      markTargetActive(
        createPassageTarget(verseNumber, span.startVerse, span.endVerse),
      );
      if (isFocusMode) {
        setOpenPassageKeys(new Set([verseNumber]));
        setOpenVerseKeys(new Set(keptVerse));
        setViewSelectedVerses(new Set(passageVerses));
      } else {
        closePassagesIntersectingRange(span.startVerse, span.endVerse);
        setOpenPassageKeys((prev) => new Set(prev).add(verseNumber));
        setOpenVerseKeys(
          (prev) => new Set([...versesOutside(prev, span), ...keptVerse]),
        );
        setViewSelectedVerses((prev) => new Set([...prev, ...passageVerses]));
      }
      setIsPassageSelection(true);
    },
    [
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      getSelectedVersesForPassageAnchor,
      isFocusMode,
      markTargetActive,
      openVerseKeys,
      setIsPassageSelection,
      setOpenPassageKeys,
      setOpenVerseKeys,
      setViewSelectedVerses,
    ],
  );

  return {
    hoveredSingleBubble,
    hoveredPassageBubble,
    handleSingleBubbleMouseEnter: setHoveredSingleBubble,
    handleSingleBubbleMouseLeave,
    handlePassageBubbleMouseEnter: setHoveredPassageBubble,
    handlePassageBubbleMouseLeave,
    selectionStart,
    selectionEnd,
    isDragging,
    isInSelection,
    clearSelection,
    handleVerseMouseDown,
    handleMouseEnter,
    handleMouseUp,
    openVerseNotes,
    openPassageNotes,
  };
}
