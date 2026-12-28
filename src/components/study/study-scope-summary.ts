import { BIBLE_BOOKS } from "@/lib/bible-books";
import { formatBookChapter } from "@/lib/verse-ref-utils";

export interface StudyScope {
  books: string[];
  chapterRanges?: Array<{
    book: string;
    startChapter: number;
    endChapter: number;
  }>;
  tags: string[];
  tagMatchMode: "any" | "all";
}

const OT_BOOKS = BIBLE_BOOKS.filter((b) => b.testament === "OT").map(
  (b) => b.name,
);
const NT_BOOKS = BIBLE_BOOKS.filter((b) => b.testament === "NT").map(
  (b) => b.name,
);
const GOSPEL_BOOKS = ["Matthew", "Mark", "Luke", "John"];
const PAULINE_BOOKS = [
  "Romans",
  "1 Corinthians",
  "2 Corinthians",
  "Galatians",
  "Ephesians",
  "Philippians",
  "Colossians",
  "1 Thessalonians",
  "2 Thessalonians",
  "1 Timothy",
  "2 Timothy",
  "Titus",
  "Philemon",
];

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((v) => setB.has(v));
}

function formatBookWithRange(
  book: string,
  ranges?: StudyScope["chapterRanges"],
): string {
  const range = ranges?.find((r) => r.book === book);
  if (!range) return book;
  if (range.startChapter === range.endChapter) {
    return formatBookChapter(book, range.startChapter);
  }
  return `${book} ${range.startChapter}\u2013${range.endChapter}`;
}

/** A name for a group of books that is too long to list. */
function bookGroupName(books: string[]): string | null {
  if (sameSet(books, OT_BOOKS)) return "Old Testament";
  if (sameSet(books, NT_BOOKS)) return "New Testament";
  if (sameSet(books, GOSPEL_BOOKS)) return "Gospels";
  if (sameSet(books, PAULINE_BOOKS)) return "Paul\u2019s Letters";
  return books.length > 3 ? `${books.length} books` : null;
}

export function formatScopeSummary(scope: StudyScope): string {
  const parts: string[] = [];

  if (scope.books.length === 0) {
    parts.push("All Scripture");
  } else {
    const groupName = bookGroupName(scope.books);
    if (groupName) {
      const isNarrowed = scope.chapterRanges?.some((r) =>
        scope.books.includes(r.book),
      );
      parts.push(isNarrowed ? `${groupName} (some chapters)` : groupName);
    } else {
      parts.push(
        scope.books
          .map((b) => formatBookWithRange(b, scope.chapterRanges))
          .join(", "),
      );
    }
  }

  if (scope.tags.length > 0) {
    parts.push(scope.tags.join(", "));
  }

  return parts.join(" \u00b7 ");
}
