import { toEsvQuery } from "./esv-query";

/**
 * The chapter anyone can try without an account, at `SAMPLE_CHAPTER_PATH`
 * (`shared/http-routes.ts`).
 */
export const SAMPLE_CHAPTER = {
  book: "John",
  chapter: 1,
  label: "John 1",
  passageId: "John-1",
} as const;

/** Linked from the sample's example note, so its preview works signed out. */
export const SAMPLE_EXAMPLE_LINK = {
  book: "Genesis",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
} as const;

/** The only ESV chapters the server gives to someone who isn't signed in. */
const SAMPLE_ESV_QUERIES: readonly string[] = [
  toEsvQuery(SAMPLE_CHAPTER.book, SAMPLE_CHAPTER.chapter),
  toEsvQuery(SAMPLE_EXAMPLE_LINK.book, SAMPLE_EXAMPLE_LINK.chapter),
];

export function isSampleEsvQuery(query: string): boolean {
  return SAMPLE_ESV_QUERIES.includes(query);
}
