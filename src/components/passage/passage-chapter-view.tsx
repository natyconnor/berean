import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache";
import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import type { Id } from "../../../convex/_generated/dataModel";
import { api } from "../../../convex/_generated/api";
import type { EsvVerse } from "../../../shared/esv-api";
import type { ChapterMemorizeControl } from "@/components/bible/chapter-header";
import { useMemorizeSheet } from "@/components/memory/memorize/memorize-context";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { useTutorial } from "@/components/tutorial/tutorial-context";
import { Button } from "@/components/ui/button";
import { useEsvPassage } from "@/hooks/use-esv-passage";
import { chapterMemorizeState } from "@/lib/chapter-memorize";
import { getAdjacentChapterDestinations } from "@/lib/chapter-navigation";
import { logInteraction } from "@/lib/dev-log";
import { saveStamp } from "@/lib/server-clock";
import type { HighlightRange } from "@/lib/highlight-utils";
import { useTabs } from "@/lib/use-tabs";
import { cn } from "@/lib/utils";
import { passageNotesInBlock } from "./hooks/passage-note-groups";
import { usePassageKeyboardShortcuts } from "./hooks/use-passage-keyboard-shortcuts";
import { usePassageNotesInteraction } from "./hooks/use-passage-notes-interaction";
import { usePassageScrollRestoration } from "./hooks/use-passage-scroll-restoration";
import { usePassageViewTour } from "./hooks/use-passage-view-tour";
import { useSectionHeaders } from "./hooks/use-section-headers";
import { PASSAGE_COLUMNS_CLASS } from "./passage-columns";
import type { VerseItem } from "./passage-verse-items";
import { PassageViewBody } from "./passage-view-body";
import { DragOpenNotes } from "./view/drag-open-notes";
import { PassageViewHeader } from "./passage-view-header";

const PASSAGE_CONTENT_GUTTER_CLASS = "pl-16 pr-5";
const PASSAGE_CONTAINER_CLASS = cn(
  "max-w-[1320px] mx-auto pb-24",
  PASSAGE_CONTENT_GUTTER_CLASS,
);
const PASSAGE_HEADER_INNER_CLASS = cn(
  "max-w-[1320px] mx-auto",
  PASSAGE_CONTENT_GUTTER_CLASS,
);
const PASSAGE_TOP_GRID_CLASS = cn("grid", PASSAGE_COLUMNS_CLASS);

interface PassageChapterViewProps {
  book: string;
  chapter: number;
  focusRange: { startVerse: number; endVerse: number } | null;
  /** Open the note groups inside `focusRange` (arrived from a search result). */
  openNotesInFocusRange: boolean;
  isFocusMode: boolean;
  toggleFocusMode: () => void;
}

export function PassageChapterView({
  book,
  chapter,
  focusRange,
  openNotesInFocusRange,
  isFocusMode,
  toggleFocusMode,
}: PassageChapterViewProps) {
  const FOCUS_GLOW_AMOUNT = 200;
  const {
    data,
    loading,
    error,
    retry: retryPassage,
  } = useEsvPassage(book, chapter);
  const savedVersesForChapter = useQuery(api.savedVerses.listForChapter, {
    book,
    chapter,
  });
  const memorizeSheet = useMemorizeSheet();
  const navigate = useNavigate();
  const chapterMemorize = useMemo(
    () => chapterMemorizeState(book, chapter, savedVersesForChapter),
    [book, chapter, savedVersesForChapter],
  );
  const memorizeControl = useMemo((): ChapterMemorizeControl | null => {
    if (!chapterMemorize) return null;
    return {
      state: chapterMemorize,
      onMemorize: (opener) => {
        logInteraction("reader", "memorize-chapter-opened", { book, chapter });
        memorizeSheet.open(
          {
            kind: "chapters",
            book,
            startChapter: chapter,
            endChapter: chapter,
          },
          { returnFocusTo: opener },
        );
      },
      onOpenPack: (packId) => {
        void navigate({ to: "/memory/$packId", params: { packId } });
      },
    };
  }, [book, chapter, chapterMemorize, memorizeSheet, navigate]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const { navigateActiveTab } = useTabs();
  const { previous, next } = getAdjacentChapterDestinations(book, chapter);
  const { showSectionHeaders, toggleSectionHeaders } = useSectionHeaders();
  const { activeTour, startTour, isFocusModeTutorialComplete } = useTutorial();
  const passageNotesInteraction = usePassageNotesInteraction(book, chapter, {
    isFocusMode,
    openNotesInRange: openNotesInFocusRange ? focusRange : null,
  });
  const {
    containerRef,
    expandedPassageRanges,
    chapterNotesReady,
    chapterScopedNotes,
    chapterNotesPanel,
    singleVerseNotes,
    passageNotesByAnchor,
    openVerseKeys,
    openPassageKeys,
    editingNoteIds,
    openEditors,
    handleAddNote,
    handleClickAway,
    normalizeForFocusMode,
    areAllNotesExpanded,
    expandAllNotes,
    collapseAllNotes,
    openNotesInSpan,
    openVerseNotes,
  } = passageNotesInteraction;

  const handleFocusModeToggle = useCallback(() => {
    const enabling = !isFocusMode;
    if (enabling) normalizeForFocusMode();
    logInteraction("reader", "focus-mode-changed", {
      book,
      chapter,
      enabled: enabling,
    });
    toggleFocusMode();
    if (enabling && !isFocusModeTutorialComplete && activeTour !== "main") {
      startTour("focusMode");
    }
  }, [
    activeTour,
    book,
    chapter,
    isFocusMode,
    isFocusModeTutorialComplete,
    normalizeForFocusMode,
    startTour,
    toggleFocusMode,
  ]);

  // Opens every note group in this chapter, as if each were clicked; they
  // close the usual ways. Once all are open it closes them. Focus keeps one
  // group open, so Expand all leaves it.
  const handleExpandAllNotesToggle = useCallback(() => {
    const expanding = !areAllNotesExpanded;
    logInteraction("reader", "expand-all-notes-changed", {
      book,
      chapter,
      enabled: expanding,
    });
    if (!expanding) {
      collapseAllNotes();
      return;
    }
    if (isFocusMode) {
      logInteraction("reader", "focus-mode-changed", {
        book,
        chapter,
        enabled: false,
      });
      toggleFocusMode();
    }
    expandAllNotes();
  }, [
    areAllNotesExpanded,
    book,
    chapter,
    collapseAllNotes,
    expandAllNotes,
    isFocusMode,
    toggleFocusMode,
  ]);

  const handleSectionHeadersToggle = useCallback(() => {
    const enabling = !showSectionHeaders;
    logInteraction("reader", "section-headers-changed", {
      book,
      chapter,
      enabled: enabling,
    });
    toggleSectionHeaders();
  }, [book, chapter, showSectionHeaders, toggleSectionHeaders]);

  const chapterHighlights = useQuery(api.highlights.getForChapter, {
    book,
    chapter,
  });
  const createHighlightMutation = useMutation(api.highlights.create);
  const removeHighlightMutation = useMutation(api.highlights.remove);
  const updateHighlightColorMutation = useMutation(api.highlights.updateColor);

  const [mutationBanner, setMutationBanner] = useState<string | null>(null);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastChapterLifecycleLogRef = useRef<string | null>(null);

  const clearMutationBanner = useCallback(() => {
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
      bannerTimeoutRef.current = null;
    }
    setMutationBanner(null);
  }, []);

  const showMutationError = useCallback((message: string) => {
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
    }
    setMutationBanner(message);
    bannerTimeoutRef.current = setTimeout(() => {
      setMutationBanner(null);
      bannerTimeoutRef.current = null;
    }, 5000);
  }, []);
  const showHighlightMutationError = useCallback(
    () => showMutationError("Couldn't update highlight. Please try again."),
    [showMutationError],
  );

  useEffect(() => {
    return () => {
      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }
    };
  }, []);

  const toggleSavedMutation = useMutation(api.savedVerses.toggle);
  const handleToggleSaved = useCallback(
    (startVerse: number, endVerse: number): Promise<boolean> =>
      toggleSavedMutation({
        book,
        chapter,
        startVerse,
        endVerse,
      })
        .then((result) => {
          logInteraction("savedVerses", "toggled", {
            book,
            chapter,
            startVerse,
            endVerse,
            result,
          });
          clearMutationBanner();
          return true;
        })
        .catch((err: unknown) => {
          logInteraction("savedVerses", "toggle-failed", {
            book,
            chapter,
            startVerse,
            endVerse,
            message: err instanceof Error ? err.message : "unknown-error",
          });
          showMutationError("Couldn't update heart. Please try again.");
          return false;
        }),
    [
      book,
      chapter,
      clearMutationBanner,
      showMutationError,
      toggleSavedMutation,
    ],
  );

  const highlightsByVerse = useMemo(() => {
    const map = new Map<number, HighlightRange[]>();
    if (!chapterHighlights) return map;
    for (const hl of chapterHighlights) {
      const ranges = map.get(hl.verse) ?? [];
      ranges.push({
        highlightId: hl._id,
        startOffset: hl.startOffset,
        endOffset: hl.endOffset,
        color: hl.color,
        createdAt: hl.createdAt,
      });
      map.set(hl.verse, ranges);
    }
    return map;
  }, [chapterHighlights]);

  const handleCreateHighlight = useCallback(
    (verse: number, startOffset: number, endOffset: number, color: string) => {
      void createHighlightMutation({
        book,
        chapter,
        verse,
        startOffset,
        endOffset,
        color,
        ...saveStamp(),
      })
        .then(() => {
          logInteraction("reader", "highlight-created", {
            book,
            chapter,
            color,
            verse,
          });
          clearMutationBanner();
        })
        .catch(() => {
          logInteraction("reader", "highlight-create-failed", {
            book,
            chapter,
            color,
            verse,
          });
          showHighlightMutationError();
        });
    },
    [
      book,
      chapter,
      clearMutationBanner,
      createHighlightMutation,
      showHighlightMutationError,
    ],
  );

  const handleDeleteHighlight = useCallback(
    (highlightId: string) => {
      void removeHighlightMutation({ id: highlightId as Id<"highlights"> })
        .then(() => {
          logInteraction("reader", "highlight-deleted", {
            book,
            chapter,
          });
          clearMutationBanner();
        })
        .catch(() => {
          logInteraction("reader", "highlight-delete-failed", {
            book,
            chapter,
          });
          showHighlightMutationError();
        });
    },
    [
      book,
      chapter,
      clearMutationBanner,
      removeHighlightMutation,
      showHighlightMutationError,
    ],
  );

  const handleRecolorHighlight = useCallback(
    (highlightId: string, color: string) => {
      void updateHighlightColorMutation({
        id: highlightId as Id<"highlights">,
        color,
      })
        .then(() => {
          logInteraction("reader", "highlight-recolored", {
            book,
            chapter,
            color,
          });
          clearMutationBanner();
        })
        .catch(() => {
          logInteraction("reader", "highlight-recolor-failed", {
            book,
            chapter,
            color,
          });
          showHighlightMutationError();
        });
    },
    [
      book,
      chapter,
      clearMutationBanner,
      showHighlightMutationError,
      updateHighlightColorMutation,
    ],
  );

  const { forceAddButtonVisible, displaySingleVerseNotes } = usePassageViewTour(
    {
      singleVerseNotes,
      openVerseKeys,
      openEditors,
      handleClickAway,
      handleAddNote,
      openVerseNotes,
    },
  );

  const hasFocusRange =
    typeof focusRange?.startVerse === "number" &&
    typeof focusRange?.endVerse === "number";

  const noteById = useMemo(() => {
    const map = new Map<Id<"notes">, NoteWithRef>();
    for (const notes of displaySingleVerseNotes.values()) {
      for (const note of notes) {
        map.set(note.noteId, note);
      }
    }
    for (const notes of passageNotesByAnchor.values()) {
      for (const note of notes) {
        map.set(note.noteId, note);
      }
    }
    for (const note of chapterScopedNotes) {
      map.set(note.noteId, note);
    }
    return map;
  }, [chapterScopedNotes, displaySingleVerseNotes, passageNotesByAnchor]);

  const hasAnyNotes = noteById.size > 0;

  const chapterNoteStats = useMemo(() => {
    let chapterNotesCount = chapterScopedNotes.length;
    let maxNotesPerVerse = 0;
    for (const notes of singleVerseNotes.values()) {
      chapterNotesCount += notes.length;
      if (notes.length > maxNotesPerVerse) {
        maxNotesPerVerse = notes.length;
      }
    }
    for (const notes of passageNotesByAnchor.values()) {
      chapterNotesCount += notes.length;
    }
    return { chapterNotesCount, maxNotesPerVerse };
  }, [chapterScopedNotes.length, passageNotesByAnchor, singleVerseNotes]);

  const filteredVerses = useMemo((): VerseItem[] => {
    if (!data) return [];

    const mergedVerses = new Set<number>();
    for (const range of expandedPassageRanges) {
      for (let v = range.startVerse; v <= range.endVerse; v++) {
        mergedVerses.add(v);
      }
    }

    const items: VerseItem[] = [];
    // Editorial section headings (____) follow the Headers toggle. Crossway
    // subheadings — Psalm 119 letters, Song speakers, psalm titles — stay on;
    // they are part of the printed ESV text the reader expects to always see.
    const midHeadingsOf = (verse: EsvVerse) => {
      if (!verse.midHeadings || verse.midHeadings.length === 0) {
        return undefined;
      }
      if (showSectionHeaders) return verse.midHeadings;
      const subs = verse.midHeadings.filter(
        (heading) => heading.variant === "sub",
      );
      return subs.length > 0 ? subs : undefined;
    };
    const headingOf = (verse: EsvVerse) =>
      showSectionHeaders ? verse.heading : undefined;
    const subheadingOf = (verse: EsvVerse) => verse.subheading;

    for (const verse of data.verses) {
      if (mergedVerses.has(verse.number)) {
        const range = expandedPassageRanges.find(
          (r) => r.anchorVerse === verse.number,
        );
        if (range) {
          const blockVerses = data.verses
            .filter(
              (v) => v.number >= range.startVerse && v.number <= range.endVerse,
            )
            .map((v) => ({
              verseNumber: v.number,
              text: v.text,
              midHeadings: midHeadingsOf(v),
            }));
          const singleNotesByVerse = new Map<number, NoteWithRef[]>();
          for (const v of blockVerses) {
            const notes = displaySingleVerseNotes.get(v.verseNumber);
            if (notes && notes.length > 0)
              singleNotesByVerse.set(v.verseNumber, notes);
          }
          const inRange = (v: EsvVerse) =>
            v.number >= range.startVerse && v.number <= range.endVerse;
          const passageNotes = passageNotesInBlock(
            range,
            passageNotesByAnchor,
            openPassageKeys,
            editingNoteIds,
          );
          items.push({
            kind: "passageGroup",
            anchorVerse: range.anchorVerse,
            heading: showSectionHeaders
              ? data.verses.find((v) => inRange(v) && v.heading)?.heading
              : undefined,
            subheading: data.verses.find((v) => inRange(v) && v.subheading)
              ?.subheading,
            verses: blockVerses,
            passageNotes: passageNotes.shown,
            closedPassageGroups: passageNotes.closed,
            singleNotesByVerse,
          });
        }
        continue;
      }

      const singleNotes = displaySingleVerseNotes.get(verse.number) ?? [];
      const passageNotes = passageNotesByAnchor.get(verse.number) ?? [];

      items.push({
        kind: "single",
        verseNumber: verse.number,
        text: verse.text,
        heading: headingOf(verse),
        subheading: subheadingOf(verse),
        midHeadings: midHeadingsOf(verse),
        singleNotes,
        passageNotes,
      });
    }

    return items;
  }, [
    data,
    editingNoteIds,
    expandedPassageRanges,
    openPassageKeys,
    passageNotesByAnchor,
    displaySingleVerseNotes,
    showSectionHeaders,
  ]);

  const currentGroupedVerses = useMemo(() => {
    const set = new Set<number>();
    for (const range of expandedPassageRanges) {
      for (let v = range.startVerse; v <= range.endVerse; v++) {
        set.add(v);
      }
    }
    return set;
  }, [expandedPassageRanges]);

  const [prevGroupedVerses, setPrevGroupedVerses] =
    useState(currentGroupedVerses);
  const [reenteringFromGroup, setReenteringFromGroup] = useState(
    () => new Set<number>(),
  );
  if (prevGroupedVerses !== currentGroupedVerses) {
    const set = new Set<number>();
    for (const v of prevGroupedVerses) {
      if (!currentGroupedVerses.has(v)) {
        set.add(v);
      }
    }
    setReenteringFromGroup(set);
    setPrevGroupedVerses(currentGroupedVerses);
  }

  const focusStartVerse = focusRange?.startVerse;
  const focusEndVerse = focusRange?.endVerse;
  const focusRequestKey = hasFocusRange
    ? `${book}|${chapter}|${focusStartVerse}|${focusEndVerse}`
    : null;
  // Notes loading in moves the verse, so scroll to it again then, but not when
  // a note is added or deleted later.
  const focusLayoutKey = focusRequestKey
    ? `${focusRequestKey}|${chapterNotesReady}`
    : null;

  useEffect(() => {
    if (loading) return;
    if (error) {
      const errorKey = `error:${book}:${chapter}:${hasFocusRange}`;
      if (lastChapterLifecycleLogRef.current === errorKey) return;
      lastChapterLifecycleLogRef.current = errorKey;
      logInteraction("reader", "chapter-load-failed", {
        book,
        chapter,
        hasFocusRange,
      });
      return;
    }
    if (!data) return;
    const loadedKey = `loaded:${book}:${chapter}:${hasFocusRange}:${data.verses.length}`;
    if (lastChapterLifecycleLogRef.current === loadedKey) return;
    lastChapterLifecycleLogRef.current = loadedKey;
    logInteraction("reader", "chapter-loaded", {
      book,
      chapter,
      hasFocusRange,
      verseCount: data.verses.length,
    });
  }, [book, chapter, data, error, hasFocusRange, loading]);

  usePassageKeyboardShortcuts({
    previous,
    next,
    navigateActiveTab,
    onToggleExpandAllNotes: handleExpandAllNotesToggle,
    onToggleFocusMode: handleFocusModeToggle,
    onToggleSectionHeaders: handleSectionHeadersToggle,
  });

  const { isScrolled } = usePassageScrollRestoration({
    book,
    chapter,
    focusStartVerse,
    focusRequestKey,
    focusLayoutKey,
    hasData: !!data,
    containerRef,
    viewportRef,
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6">
        <div className="max-w-md space-y-2 rounded-lg border border-border bg-card px-4 py-3 text-center shadow-sm">
          <p className="text-sm font-medium text-foreground">
            Couldn&apos;t load this chapter
          </p>
          <p className="text-xs text-muted-foreground">{error}</p>
          <Button
            type="button"
            size="sm"
            className="mt-1"
            onClick={() => {
              logInteraction("reader", "chapter-retry-requested", {
                book,
                chapter,
              });
              retryPassage();
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const passageKey = `${book}-${chapter}`;

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {mutationBanner ? (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-center text-sm text-destructive"
        >
          {mutationBanner}
        </div>
      ) : null}
      <PassageViewHeader
        book={book}
        chapter={chapter}
        isScrolled={isScrolled}
        passageGridClass={PASSAGE_COLUMNS_CLASS}
        headerInnerClass={PASSAGE_HEADER_INNER_CLASS}
        areAllNotesExpanded={areAllNotesExpanded}
        isFocusMode={isFocusMode}
        showSectionHeaders={showSectionHeaders}
        hasAnyNotes={hasAnyNotes}
        chapterNotesCount={chapterNoteStats.chapterNotesCount}
        maxNotesPerVerse={chapterNoteStats.maxNotesPerVerse}
        onToggleExpandAllNotes={handleExpandAllNotesToggle}
        onToggleFocusMode={handleFocusModeToggle}
        onToggleSectionHeaders={handleSectionHeadersToggle}
        chapterScopedNoteCount={chapterScopedNotes.length}
        chapterNotesOpen={chapterNotesPanel.overlayOpen}
        hasChapterDraft={chapterNotesPanel.hasChapterDraft}
        onChapterNotesClick={chapterNotesPanel.handleHeaderToggle}
        memorize={memorizeControl}
      />

      <DragOpenNotes
        containerRef={containerRef}
        viewportRef={viewportRef}
        enabled={!isFocusMode && activeTour === null}
        onOpenSpan={openNotesInSpan}
      />
      <PassageViewBody
        book={book}
        chapter={chapter}
        dataCopyright={data.copyright}
        passageKey={passageKey}
        containerClass={PASSAGE_CONTAINER_CLASS}
        topGridClass={PASSAGE_TOP_GRID_CLASS}
        passageGridClass={PASSAGE_COLUMNS_CLASS}
        viewportRef={viewportRef}
        filteredVerses={filteredVerses}
        showSectionHeaders={showSectionHeaders}
        passageNotesInteraction={passageNotesInteraction}
        isFocusMode={isFocusMode}
        focusGlowAmount={FOCUS_GLOW_AMOUNT}
        hasFocusRange={hasFocusRange}
        focusRange={focusRange}
        reenteringFromGroup={reenteringFromGroup}
        highlightsByVerse={highlightsByVerse}
        forceAddButtonVisible={forceAddButtonVisible}
        onCreateHighlight={handleCreateHighlight}
        onDeleteHighlight={handleDeleteHighlight}
        onRecolorHighlight={handleRecolorHighlight}
        savedVersesForChapter={savedVersesForChapter}
        onToggleSaved={handleToggleSaved}
        tourActive={activeTour !== null}
      />
    </div>
  );
}
