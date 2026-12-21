/**
 * Passage sticky chrome uses *container* queries, not the viewport.
 *
 * Compact in stages as the header gets tighter:
 *
 * 1. Passage column (`@container/chapter-chrome`): `@max-2xl` is 42rem
 *    (672px), so the Headers word collapses once the passage track narrows
 *    below that.
 * 2. Whole header (`@container/passage-header`): notes chrome follows the
 *    header, not the notes track. Notes cap at 440px on wide screens and
 *    floor at 17.5rem, so a query on the notes column would not match the
 *    window.
 *    - `@max-5xl` (64rem / 1024px): hide the Expand / Focus words.
 *    This width is the header's content box, inside the gutter
 *    (`pl-16` + `pr-5` = 84px). It trips around a 1108px window.
 * 3. Passage column under `@max-xs` (20rem / 320px): drop the Headers switch
 *    and the Memorize button from the row. The layout holds the passage track at
 *    about 24rem on a 768px window, so both stay; they leave only when that
 *    column itself is under 20rem. H still toggles section headings from the
 *    keyboard.
 *
 * At a typical 1280px window the header content box is still above
 * 5xl, so those words stay. They drop once the window is actually tight.
 */
export const CHAPTER_CHROME_CONTAINER_CLASS = "@container/chapter-chrome";
export const CHAPTER_CHROME_COMPACT_LABEL_CLASS =
  "@max-2xl/chapter-chrome:sr-only";
export const CHAPTER_CHROME_TIGHT_HIDE_CLASS = "@max-xs/chapter-chrome:hidden";
export const CHAPTER_CHROME_MEMORIZE_CROWDED_HIDE_CLASS =
  "@max-lg/chapter-chrome:hidden";

export const PASSAGE_HEADER_CONTAINER_CLASS = "@container/passage-header";
export const NOTES_CHROME_COMPACT_LABEL_CLASS =
  "@max-5xl/passage-header:sr-only";

export const SHORTCUT_KBD_CLASS =
  "rounded border bg-muted px-1 py-0 text-[10px] font-medium leading-none text-muted-foreground";
