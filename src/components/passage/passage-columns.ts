/**
 * Shared passage / notes tracks. Header, verse rows, grouped passages, and
 * the chapter-notes overlay must use the same class or the columns drift.
 *
 * `gap-5`, content gutter `pl-16 pr-5`, cap 1320px: notes prefer a 440px cap
 * on wide screens (about 776 / 440 at the cap, 736 / 440 at 1280) while the
 * passage track takes the 1.1fr remainder. Once scripture would fall below
 * 24rem, notes give width back toward 17.5rem: around 900 / 861 / 768 that is
 * about 384 / 412, 384 / 373, and 384 / 280.
 */
export const PASSAGE_COLUMNS_CLASS =
  "grid-cols-[minmax(24rem,1.1fr)_minmax(17.5rem,440px)] gap-5";
