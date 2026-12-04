import type { VerseRef } from "./verse-ref";

/**
 * Stable string key for a verse reference. Shared between Convex (distinct
 * passage counting) and client code (study deck card identity) so the two
 * formats never drift.
 */
export function verseRefKey(ref: VerseRef): string {
  const base = `${ref.book}|${ref.chapter}|${ref.startVerse}|${ref.endVerse}`;
  return ref.scope === "chapter" ? `${base}|chapter` : base;
}
