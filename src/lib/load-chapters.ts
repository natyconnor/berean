import type { EsvChapterData } from "../../shared/esv-api";
import { toEsvQuery } from "../../shared/esv-query";
import { getCachedPassage, setCachedPassage } from "./esv-passage-cache";

export type FetchChaptersBatch = (args: {
  book: string;
  chapters: number[];
}) => Promise<Array<{ chapter: number; data: EsvChapterData }>>;

export function chapterKey(book: string, chapter: number): string {
  return `${book}|${chapter}`;
}

/**
 * ESV text of each chapter by {@link chapterKey}: from the passage cache when
 * warm, else one fetch per book, which warms it.
 */
export async function loadChapters(
  fetchChaptersBatch: FetchChaptersBatch,
  chapters: readonly { book: string; chapter: number }[],
): Promise<Map<string, EsvChapterData>> {
  const byChapter = new Map<string, EsvChapterData>();
  const missingByBook = new Map<string, number[]>();
  for (const { book, chapter } of chapters) {
    const cached = getCachedPassage(toEsvQuery(book, chapter));
    if (cached) {
      byChapter.set(chapterKey(book, chapter), cached);
    } else {
      missingByBook.set(book, [...(missingByBook.get(book) ?? []), chapter]);
    }
  }
  for (const [book, missing] of missingByBook) {
    for (const { chapter, data } of await fetchChaptersBatch({
      book,
      chapters: missing,
    })) {
      setCachedPassage(toEsvQuery(book, chapter), data);
      byChapter.set(chapterKey(book, chapter), data);
    }
  }
  return byChapter;
}
