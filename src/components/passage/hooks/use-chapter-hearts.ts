import { useCallback, useMemo, useState } from "react";
import { useLiveNow } from "@/hooks/use-live-now";
import {
  passageHeartCopy,
  verseHeartMemoryCopy,
} from "@/lib/heart-memory-copy";
import { masteryRingFraction } from "@/lib/mastery-ring";
import { formatSpanTitle } from "@/lib/memorize-target";
import type { MemoryStatus } from "@/lib/memory-scheduler";
import type { PassageHeartInfo } from "@/lib/passage-heart-info";
import { passageRailSegments } from "@/lib/passage-rail";
import { hasExactSavedSpan } from "@/lib/saved-verse-utils";
import { countVerseWords } from "@/lib/verse-hint";
import type { PassageRailMark } from "../passage-heart-rail";
import { verseSpanOfItem, type VerseItem } from "../passage-verse-items";
import type { PassageHeartControl } from "../verse-row";
import type { GroupSelectionBar } from "../view/passage-group-with-notes";
import type { SavedPassageAtAnchor } from "../view/verse-row-with-notes";
import {
  isSpanMemorizing,
  useHeartMemorizeNudge,
} from "./use-heart-memorize-nudge";

export type SavedSpan = {
  startVerse: number;
  endVerse: number;
  memory?: {
    status: MemoryStatus;
    learnStage: number;
    stageReps?: number;
    ease?: number;
    intervalDays: number;
    dueAt: number;
    lastReviewedAt?: number;
    inMemory: boolean;
  };
  stopsMemorizing?: boolean;
  passageMemoryId?: string;
  passage?: PassageHeartInfo;
};

/** A verse on a memorized passage's rail in this chapter. */
type RailEntry = {
  mark: PassageRailMark;
  /** The verse above is on the rail too, so the rail runs past a heading here. */
  joinsAbove: boolean;
};

/**
 * The chapter's hearts as each verse row and open block shows them. Rows are
 * `memo`, so everything here keeps its identity until the hearts, the
 * selection or the verses drawn change: hovering a verse must not rebuild it.
 */
export function useChapterHearts({
  book,
  chapter,
  items,
  savedVersesForChapter,
  onToggleSaved,
  selectedVerses,
  isPassageSelection,
  onClearSelection,
  suppressed,
}: {
  book: string;
  chapter: number;
  items: VerseItem[];
  savedVersesForChapter: SavedSpan[] | undefined;
  /** Resolves to false when the change could not be saved. */
  onToggleSaved: (
    startVerse: number,
    endVerse: number,
  ) => Promise<boolean> | void;
  selectedVerses: ReadonlySet<number>;
  isPassageSelection: boolean;
  onClearSelection: () => void;
  /** Focus mode or a tour: no selection bar and no popover after hearting. */
  suppressed: boolean;
}) {
  const savedSpans = useMemo(
    () => savedVersesForChapter ?? [],
    [savedVersesForChapter],
  );

  const now = useLiveNow();

  const wordsByVerse = useMemo(() => {
    const words = new Map<number, number>();
    for (const item of items) {
      for (const verse of item.kind === "single" ? [item] : item.verses) {
        words.set(verse.verseNumber, countVerseWords(verse.text));
      }
    }
    return words;
  }, [items]);

  // Ring and memorizing copy for the exact (lo, hi) span, if it's hearted and
  // in Memory. Read from the same per-chapter saved-verses query (no extra
  // per-verse fetch), so the ring adds zero query round-trips.
  const spanHeartMemory = useCallback(
    (
      startVerse: number,
      endVerse: number,
    ): Pick<PassageHeartControl, "masteryFraction" | "memoryCopy"> => {
      const memory = savedSpans.find(
        (s) => s.startVerse === startVerse && s.endVerse === endVerse,
      )?.memory;
      if (!memory?.inMemory) return { masteryFraction: 0 };
      let wordCount = 0;
      for (let verse = startVerse; verse <= endVerse; verse += 1) {
        wordCount += wordsByVerse.get(verse) ?? 0;
      }
      return {
        masteryFraction: masteryRingFraction(
          memory.status,
          memory.intervalDays,
          memory.learnStage,
          memory.stageReps ?? 0,
          memory.ease,
          wordCount,
        ),
        memoryCopy: verseHeartMemoryCopy(memory, now),
      };
    },
    [now, savedSpans, wordsByVerse],
  );

  const { heartClicked, heartedClicked, nudge } = useHeartMemorizeNudge({
    suppressed,
  });

  const spanTitle = useCallback(
    (startVerse: number, endVerse: number) =>
      formatSpanTitle({ book, chapter, startVerse, endVerse }),
    [book, chapter],
  );

  const stopsMemorizingSpan = useCallback(
    (startVerse: number, endVerse: number) =>
      savedSpans.some(
        (s) =>
          s.startVerse === startVerse &&
          s.endVerse === endVerse &&
          s.stopsMemorizing === true,
      ),
    [savedSpans],
  );

  const toggleHeart = useCallback(
    (startVerse: number, endVerse: number, anchor: HTMLElement) => {
      heartClicked({ book, chapter, startVerse, endVerse }, anchor, savedSpans);
      return onToggleSaved(startVerse, endVerse);
    },
    [book, chapter, heartClicked, onToggleSaved, savedSpans],
  );

  // A heart already on offers Memorize or Unheart when clicked, unless
  // unhearting stops memorizing (it confirms) or another heart is memorizing
  // the span (it just unhearts).
  const offersChoices = useCallback(
    (startVerse: number, endVerse: number) =>
      !stopsMemorizingSpan(startVerse, endVerse) &&
      !isSpanMemorizing(startVerse, endVerse, savedSpans),
    [savedSpans, stopsMemorizingSpan],
  );

  const offerChoices = useCallback(
    (
      startVerse: number,
      endVerse: number,
      anchor: HTMLElement,
      unheart: () => void,
    ) =>
      heartedClicked({ book, chapter, startVerse, endVerse }, anchor, unheart),
    [book, chapter, heartedClicked],
  );

  const [hoveredSavedPassage, setHoveredSavedPassage] = useState<{
    startVerse: number;
    endVerse: number;
  } | null>(null);
  // Unhearting removes the pill under the pointer, and React sends no
  // mouseleave for an element that is gone.
  if (
    hoveredSavedPassage &&
    !hasExactSavedSpan(
      savedSpans,
      hoveredSavedPassage.startVerse,
      hoveredSavedPassage.endVerse,
    )
  ) {
    setHoveredSavedPassage(null);
  }

  const handleSavedPassageHoverEnter = useCallback(
    (startVerse: number, endVerse: number) => {
      setHoveredSavedPassage({ startVerse, endVerse });
    },
    [],
  );

  const handleSavedPassageHoverLeave = useCallback(() => {
    setHoveredSavedPassage(null);
  }, []);

  // A memorized passage shows once: its heart level with its first verse and
  // a rail over its verses, instead of a range pill. When passages overlap,
  // the first claims the shared verses; one that claims none keeps its pill.
  const passageRail = useMemo(() => {
    const entries = new Map<number, RailEntry>();
    const drawnSpans = new Set<SavedSpan>();
    for (const span of savedSpans) {
      const { passage } = span;
      if (!passage) continue;
      const segments = passageRailSegments(passage);
      const first = segments[0];
      if (!first || entries.has(first.verse)) continue;
      drawnSpans.add(span);
      const copy = passageHeartCopy(passage, now);
      for (const segment of segments) {
        if (entries.has(segment.verse)) continue;
        entries.set(segment.verse, {
          joinsAbove: segment.joinsAbove,
          mark: {
            stroke: segment.stroke,
            heart: segment.heart
              ? {
                  learnedFraction:
                    passage.totalVerses > 0
                      ? passage.learnedVerses / passage.totalVerses
                      : 0,
                  tooltip: copy.tooltip,
                  ariaLabel: copy.ariaLabel,
                  title: passage.title,
                  onUnheart: () =>
                    void onToggleSaved(span.startVerse, span.endVerse),
                  onHoverChange: (hovering) =>
                    hovering
                      ? handleSavedPassageHoverEnter(
                          span.startVerse,
                          span.endVerse,
                        )
                      : handleSavedPassageHoverLeave(),
                }
              : null,
          },
        });
      }
    }
    const marks = new Map<number, PassageRailMark>();
    for (const [verse, entry] of entries) marks.set(verse, entry.mark);
    return { entries, marks, drawnSpans };
  }, [
    handleSavedPassageHoverEnter,
    handleSavedPassageHoverLeave,
    now,
    onToggleSaved,
    savedSpans,
  ]);

  const railPastHeadings = useCallback(
    (verseNumber: number | undefined, hasHeading: boolean) => {
      if (!hasHeading || verseNumber === undefined) return null;
      const entry = passageRail.entries.get(verseNumber);
      return entry?.joinsAbove ? entry.mark.stroke : null;
    },
    [passageRail],
  );

  /** Each single verse row's rail mark, meeting the rail past its heading. */
  const railMarksByRow = useMemo(() => {
    const marks = new Map<number, PassageRailMark>();
    for (const item of items) {
      if (item.kind !== "single") continue;
      const mark = passageRail.marks.get(item.verseNumber);
      if (!mark) continue;
      const pastHeading = railPastHeadings(
        item.verseNumber,
        Boolean(item.heading || item.subheading),
      );
      marks.set(
        item.verseNumber,
        pastHeading ? { ...mark, flushTop: true } : mark,
      );
    }
    return marks;
  }, [items, passageRail, railPastHeadings]);

  const savedPassagesByAnchor = useMemo(() => {
    const map = new Map<number, SavedPassageAtAnchor[]>();
    for (const span of savedSpans) {
      const { startVerse, endVerse } = span;
      if (startVerse === endVerse) continue;
      if (passageRail.drawnSpans.has(span)) continue;
      const arr = map.get(startVerse) ?? [];
      arr.push({
        startVerse,
        endVerse,
        stopsMemorizing: span.stopsMemorizing === true,
        onOfferChoices: offersChoices(startVerse, endVerse)
          ? (anchor) =>
              offerChoices(
                startVerse,
                endVerse,
                anchor,
                () => void onToggleSaved(startVerse, endVerse),
              )
          : undefined,
      });
      map.set(startVerse, arr);
    }
    return map;
  }, [offerChoices, offersChoices, onToggleSaved, passageRail, savedSpans]);

  const multiVersePassageSelection =
    isPassageSelection && selectedVerses.size > 1;
  const selectionStart = multiVersePassageSelection
    ? Math.min(...selectedVerses)
    : null;
  const selectionEnd = multiVersePassageSelection
    ? Math.max(...selectedVerses)
    : null;

  // Each row's heart. While a range is selected only its first verse has one,
  // and it hearts the range.
  const closedHeartsByVerse = useMemo(() => {
    const heartFor = (
      startVerse: number,
      endVerse: number,
    ): PassageHeartControl => ({
      filled: hasExactSavedSpan(savedSpans, startVerse, endVerse),
      onToggle: (anchor) => toggleHeart(startVerse, endVerse, anchor),
      ...spanHeartMemory(startVerse, endVerse),
      stopsMemorizing: stopsMemorizingSpan(startVerse, endVerse),
      reference: spanTitle(startVerse, endVerse),
      onOfferChoices: offersChoices(startVerse, endVerse)
        ? (anchor, unheart) =>
            offerChoices(startVerse, endVerse, anchor, unheart)
        : undefined,
      nudgeOpen: false,
    });
    const hearts = new Map<number, PassageHeartControl>();
    if (selectionStart !== null && selectionEnd !== null) {
      return hearts.set(selectionStart, {
        ...heartFor(selectionStart, selectionEnd),
        alwaysVisible: true,
      });
    }
    for (const item of items) {
      if (item.kind !== "single") continue;
      const { verseNumber } = item;
      const heart = heartFor(verseNumber, verseNumber);
      hearts.set(
        verseNumber,
        // Inside a memorized passage, progress lives on the passage heart.
        passageRail.entries.has(verseNumber)
          ? { ...heart, masteryFraction: 0, memoryCopy: undefined }
          : heart,
      );
    }
    return hearts;
  }, [
    items,
    offerChoices,
    offersChoices,
    passageRail,
    savedSpans,
    selectionEnd,
    selectionStart,
    spanHeartMemory,
    spanTitle,
    stopsMemorizingSpan,
    toggleHeart,
  ]);

  // Apart from the rest, so opening the popover changes only its own row.
  const nudgeSpan = nudge.offer?.span;
  const heartsByVerse = useMemo(() => {
    if (!nudgeSpan) return closedHeartsByVerse;
    const { startVerse, endVerse } = nudgeSpan;
    const heart = closedHeartsByVerse.get(startVerse);
    if (!heart || endVerse !== (selectionEnd ?? startVerse)) {
      return closedHeartsByVerse;
    }
    return new Map(closedHeartsByVerse).set(startVerse, {
      ...heart,
      nudgeOpen: true,
    });
  }, [closedHeartsByVerse, nudgeSpan, selectionEnd]);

  /** The selection bar of each open block whose verses are all selected. */
  const selectionBarsByAnchor = useMemo(() => {
    const bars = new Map<number, GroupSelectionBar>();
    if (suppressed) return bars;
    for (const item of items) {
      if (
        item.kind !== "passageGroup" ||
        item.verses.length === 0 ||
        !item.verses.every((verse) => selectedVerses.has(verse.verseNumber))
      ) {
        continue;
      }
      const { startVerse, endVerse } = verseSpanOfItem(item);
      bars.set(item.anchorVerse, {
        reference: spanTitle(startVerse, endVerse),
        hearted: hasExactSavedSpan(savedSpans, startVerse, endVerse),
        stopsMemorizing: stopsMemorizingSpan(startVerse, endVerse),
        onToggleHeart: (anchor) =>
          void toggleHeart(startVerse, endVerse, anchor),
        onOfferChoices: offersChoices(startVerse, endVerse)
          ? (anchor) =>
              offerChoices(
                startVerse,
                endVerse,
                anchor,
                () => void onToggleSaved(startVerse, endVerse),
              )
          : undefined,
        onClear: onClearSelection,
      });
    }
    return bars;
  }, [
    items,
    offerChoices,
    offersChoices,
    onClearSelection,
    onToggleSaved,
    savedSpans,
    selectedVerses,
    spanTitle,
    stopsMemorizingSpan,
    suppressed,
    toggleHeart,
  ]);

  return {
    nudge,
    hoveredSavedPassage,
    handleSavedPassageHoverEnter,
    handleSavedPassageHoverLeave,
    railMarks: passageRail.marks,
    railMarksByRow,
    railPastHeadings,
    savedPassagesByAnchor,
    heartsByVerse,
    selectionBarsByAnchor,
  };
}
