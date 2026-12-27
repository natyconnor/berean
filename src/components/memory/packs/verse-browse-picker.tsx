import { useMemo, useState } from "react";
import { ArrowLeft, Heart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEsvReference } from "@/hooks/use-esv-reference";
import { BIBLE_BOOKS, type BookInfo } from "@/lib/bible-books";
import { getChapterVerseCount } from "@/lib/bible-verse-counts";
import { alreadyHeartedLeadIn } from "@/lib/hearted-span-copy";
import {
  heartedRunsForChapter,
  overlappingSpans,
  type VerseSpan,
} from "@/lib/hearted-verse-coverage";
import { formatVerseRefTitle } from "@/lib/verse-ref-utils";
import { cn } from "@/lib/utils";

import type { HeartedVerse } from "./pack-verse-types";

interface VerseRange {
  start: number;
  end: number;
}

interface VerseBrowsePickerProps {
  heartedVerses: ReadonlyArray<HeartedVerse>;
  onSelect: (span: VerseSpan) => void;
}

export function VerseBrowsePicker({
  heartedVerses,
  onSelect,
}: VerseBrowsePickerProps) {
  const [search, setSearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [selectedBook, setSelectedBook] = useState<BookInfo | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(null);
  const [chapterDigits, setChapterDigits] = useState("");

  const filteredBooks = useMemo(
    () =>
      BIBLE_BOOKS.filter(
        (book) =>
          book.name.toLowerCase().includes(search.toLowerCase()) ||
          book.abbreviation.toLowerCase().includes(search.toLowerCase()),
      ),
    [search],
  );

  const verseCount =
    selectedBook && selectedChapter
      ? getChapterVerseCount(selectedBook.name, selectedChapter)
      : null;

  // `chapterDigits` holds only digits; empty parses to NaN, which matches none.
  const typedChapter = parseInt(chapterDigits, 10);
  const highlightedChapter =
    selectedBook && typedChapter >= 1 && typedChapter <= selectedBook.chapters
      ? typedChapter
      : null;

  const chapterInputInvalid =
    chapterDigits.length > 0 && highlightedChapter === null;

  function selectBook(book: BookInfo) {
    setSelectedBook(book);
    setSearch("");
    setHighlightedIndex(BIBLE_BOOKS.indexOf(book));
    setChapterDigits("");
    setSelectedChapter(book.chapters === 1 ? 1 : null);
  }

  function selectChapter(chapter: number) {
    setChapterDigits(String(chapter));
    setSelectedChapter(chapter);
  }

  if (!selectedBook) {
    return (
      <div className="space-y-2">
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setHighlightedIndex(0);
          }}
          placeholder="Search books…"
          className="h-9"
          autoFocus
          aria-label="Search Bible books"
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              const book = filteredBooks[highlightedIndex];
              if (book) selectBook(book);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlightedIndex((index) =>
                Math.min(index + 1, filteredBooks.length - 1),
              );
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlightedIndex((index) => Math.max(index - 1, 0));
            }
          }}
        />
        <ScrollArea className="h-56 rounded-lg border">
          <div className="p-1.5">
            {(["OT", "NT"] as const).map((testament) => {
              const books = filteredBooks.filter(
                (book) => book.testament === testament,
              );
              if (books.length === 0) return null;
              return (
                <div key={testament}>
                  <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">
                    {testament === "OT" ? "Old Testament" : "New Testament"}
                  </div>
                  {books.map((book) => {
                    const globalIndex = filteredBooks.indexOf(book);
                    return (
                      <button
                        key={book.name}
                        type="button"
                        onMouseEnter={() => setHighlightedIndex(globalIndex)}
                        onClick={() => selectBook(book)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors cursor-pointer",
                          globalIndex === highlightedIndex
                            ? "bg-primary text-primary-foreground"
                            : "hover:bg-muted",
                        )}
                      >
                        <span>{book.name}</span>
                        <span
                          className={cn(
                            "text-xs",
                            globalIndex === highlightedIndex
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground",
                          )}
                        >
                          {book.chapters} ch
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>
    );
  }

  if (!selectedChapter) {
    return (
      <div className="space-y-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 h-8 gap-1.5 text-muted-foreground"
          onClick={() => {
            setChapterDigits("");
            setHighlightedIndex(BIBLE_BOOKS.indexOf(selectedBook));
            setSelectedBook(null);
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {selectedBook.name}
        </Button>
        <div className="space-y-1">
          <Input
            placeholder="Chapter number…"
            value={chapterDigits}
            onChange={(event) => {
              setChapterDigits(event.target.value.replace(/\D/g, ""));
            }}
            className="h-9"
            autoFocus
            aria-label="Chapter number"
            aria-invalid={chapterInputInvalid}
            aria-describedby={
              chapterInputInvalid
                ? "verse-browse-picker-chapter-error"
                : undefined
            }
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (highlightedChapter !== null) {
                  selectChapter(highlightedChapter);
                }
              }
            }}
          />
          {chapterInputInvalid ? (
            <p
              id="verse-browse-picker-chapter-error"
              className="text-xs text-destructive"
              role="alert"
            >
              Invalid chapter number for this book.
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {Array.from(
            { length: selectedBook.chapters },
            (_, index) => index + 1,
          ).map((chapter) => {
            return (
              <button
                key={chapter}
                type="button"
                onClick={() => selectChapter(chapter)}
                className={cn(
                  "h-9 rounded-md text-sm font-medium transition-colors cursor-pointer",
                  chapter === highlightedChapter
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted hover:bg-primary hover:text-primary-foreground",
                )}
              >
                {chapter}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 h-8 gap-1.5 text-muted-foreground"
        onClick={() => setSelectedChapter(null)}
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
        {selectedBook.name} {selectedChapter}
      </Button>
      {verseCount === null ? (
        <p className="rounded-lg border px-3 py-8 text-center text-sm text-muted-foreground">
          Verse counts are unavailable for this chapter.
        </p>
      ) : (
        <VerseRangeGrid
          book={selectedBook.name}
          chapter={selectedChapter}
          verseCount={verseCount}
          heartedVerses={heartedVerses}
          onSelect={onSelect}
        />
      )}
    </div>
  );
}

function VerseRangeGrid({
  book,
  chapter,
  verseCount,
  heartedVerses,
  onSelect,
}: {
  book: string;
  chapter: number;
  verseCount: number;
  heartedVerses: ReadonlyArray<HeartedVerse>;
  onSelect: (span: VerseSpan) => void;
}) {
  const [range, setRange] = useState<VerseRange | null>(null);
  const [hoveredVerse, setHoveredVerse] = useState<number | null>(null);

  const isSingle = range !== null && range.start === range.end;
  const anchor = isSingle ? range.start : null;

  const previewRange =
    anchor !== null && hoveredVerse !== null && hoveredVerse !== anchor
      ? {
          start: Math.min(anchor, hoveredVerse),
          end: Math.max(anchor, hoveredVerse),
        }
      : null;

  const span: VerseSpan | null = useMemo(
    () =>
      range
        ? { book, chapter, startVerse: range.start, endVerse: range.end }
        : null,
    [range, book, chapter],
  );

  const heartedRuns = useMemo(
    () => heartedRunsForChapter(heartedVerses, book, chapter, verseCount),
    [heartedVerses, book, chapter, verseCount],
  );

  const relatedHearted = useMemo(() => {
    if (!span) return [];
    return overlappingSpans(span, heartedVerses);
  }, [span, heartedVerses]);

  const { data: esvData, loading: esvLoading } = useEsvReference(span);
  const esvText = esvData?.verses
    .map((verse) => verse.text)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  function isInSelectionOrPreview(verse: number): boolean {
    if (
      previewRange &&
      verse >= previewRange.start &&
      verse <= previewRange.end
    ) {
      return true;
    }
    return range !== null && verse >= range.start && verse <= range.end;
  }

  function handleVerseClick(verse: number) {
    if (range === null) {
      setRange({ start: verse, end: verse });
      return;
    }
    if (isSingle) {
      if (verse === range.start) {
        setRange(null);
      } else {
        setRange({
          start: Math.min(range.start, verse),
          end: Math.max(range.start, verse),
        });
      }
      return;
    }
    // Multi-verse range: click inside narrows, click outside expands.
    if (verse >= range.start && verse <= range.end) {
      setRange({ start: verse, end: verse });
    } else if (Math.abs(verse - range.start) <= Math.abs(verse - range.end)) {
      setRange({ start: Math.min(verse, range.start), end: range.end });
    } else {
      setRange({ start: range.start, end: Math.max(verse, range.end) });
    }
  }

  function getCellStyle(verse: number, covered: boolean): string {
    if (
      previewRange &&
      verse >= previewRange.start &&
      verse <= previewRange.end
    ) {
      if (verse === anchor) {
        return "bg-primary text-primary-foreground ring-2 ring-primary/50";
      }
      return "bg-primary/20 text-primary";
    }
    if (range && verse >= range.start && verse <= range.end) {
      if (verse === anchor) {
        return "bg-primary text-primary-foreground ring-2 ring-primary/50";
      }
      return "bg-primary text-primary-foreground";
    }
    if (covered) {
      return "bg-rose-500/15 text-foreground hover:bg-rose-500/25 dark:bg-rose-400/20 dark:hover:bg-rose-400/30";
    }
    return "bg-muted hover:bg-primary/10 hover:text-primary";
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {range === null
          ? "Tap a verse, then tap another to select a range."
          : isSingle
            ? "Tap another verse to make a range, or tap it again to clear."
            : "Tap inside the range to narrow, or outside to expand."}
      </p>
      <ScrollArea className="h-48 rounded-lg border">
        <div
          className="grid grid-cols-6 gap-1.5 p-2"
          onMouseLeave={() => setHoveredVerse(null)}
        >
          {Array.from({ length: verseCount }, (_, index) => {
            const verse = index + 1;
            const heartedRun = heartedRuns.find(
              (run) => verse >= run.start && verse <= run.end,
            );
            const paintCoverage =
              heartedRun !== undefined && !isInSelectionOrPreview(verse);
            const onPrimaryFill =
              (previewRange !== null && verse === anchor) ||
              (previewRange === null &&
                range !== null &&
                verse >= range.start &&
                verse <= range.end);
            return (
              <button
                key={verse}
                type="button"
                onClick={() => handleVerseClick(verse)}
                onMouseEnter={() => setHoveredVerse(verse)}
                aria-label={
                  heartedRun
                    ? `Verse ${verse}, already hearted`
                    : `Verse ${verse}`
                }
                className={cn(
                  "relative flex h-10 items-center justify-center rounded-md text-sm font-medium transition-colors",
                  getCellStyle(verse, paintCoverage),
                  paintCoverage && verse > heartedRun.start && "rounded-l-none",
                  paintCoverage && verse < heartedRun.end && "rounded-r-none",
                )}
              >
                {verse}
                {heartedRun ? (
                  <Heart
                    className={cn(
                      "pointer-events-none absolute right-0.5 top-0.5 h-2.5 w-2.5",
                      onPrimaryFill
                        ? "fill-rose-200 text-rose-200"
                        : "fill-rose-500 text-rose-500 dark:fill-rose-400 dark:text-rose-400",
                    )}
                    aria-hidden
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </ScrollArea>
      {span ? (
        <div className="space-y-2">
          {relatedHearted.length > 0 ? (
            <div className="space-y-1">
              {relatedHearted.map((offer) => {
                const label = formatVerseRefTitle(offer);
                const isExact =
                  offer.startVerse === span.startVerse &&
                  offer.endVerse === span.endVerse;
                return (
                  <p
                    key={`${offer.book}:${offer.chapter}:${offer.startVerse}-${offer.endVerse}`}
                    className="text-xs text-muted-foreground"
                  >
                    {alreadyHeartedLeadIn(offer.memory?.status)} {label}
                    {isExact ? (
                      "."
                    ) : (
                      <>
                        {" — "}
                        <button
                          type="button"
                          className="font-medium text-primary hover:underline"
                          onClick={() => {
                            setRange({
                              start: offer.startVerse,
                              end: offer.endVerse,
                            });
                            setHoveredVerse(null);
                          }}
                        >
                          Use {label} instead?
                        </button>
                      </>
                    )}
                  </p>
                );
              })}
            </div>
          ) : null}
          <div className="space-y-2 rounded-lg border bg-muted/30 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-medium">
                {formatVerseRefTitle(span)}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-muted-foreground"
                  onClick={() => {
                    setRange(null);
                    setHoveredVerse(null);
                  }}
                >
                  Clear
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 whitespace-nowrap"
                  onClick={() => {
                    onSelect(span);
                    setRange(null);
                    setHoveredVerse(null);
                  }}
                >
                  Memorize
                </Button>
              </div>
            </div>
            <p className="line-clamp-4 text-xs leading-relaxed text-muted-foreground">
              {esvText
                ? esvText
                : esvLoading
                  ? "Loading verse text…"
                  : "Verse text is temporarily unavailable."}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
