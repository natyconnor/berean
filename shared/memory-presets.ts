import { getChapterVerseCount } from "../src/lib/bible-verse-counts";
import type { MemorizeTarget } from "../src/lib/memorize-target";
import {
  formatPassageRange,
  rangeChapterSpans,
  rangeVerseCount,
  type PassageRange,
} from "../src/lib/passage-range";
import type { FullScope } from "../src/lib/scope-equality";
import { formatVerseRef } from "../src/lib/verse-ref-utils";

/**
 * Curated memory presets. Add another pack by appending to this module.
 * References only — verse text is loaded from the ESV at read time.
 * A letter suffix in a source citation (3a, 6b) is stored as the whole verse.
 */

export interface PresetPassage {
  id: string;
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
}

export type ChapterPresetGroup = "Psalms" | "Prophets" | "Gospels" | "Letters";

export const CHAPTER_PRESET_GROUPS: readonly ChapterPresetGroup[] = [
  "Psalms",
  "Prophets",
  "Gospels",
  "Letters",
];

export interface CollectionPreset {
  kind: "collection";
  id: string;
  title: string;
  description: string;
  passages: readonly PresetPassage[];
}

/**
 * A passage learned in order. Whole chapters, unless `startVerse` (in
 * `startChapter`) or `endVerse` (in `endChapter`) start or end it mid-chapter.
 */
export interface ChapterPreset {
  kind: "chapter";
  id: string;
  title: string;
  book: string;
  startChapter: number;
  endChapter: number;
  startVerse?: number;
  endVerse?: number;
  group: ChapterPresetGroup;
}

export type MemoryPreset = CollectionPreset | ChapterPreset;

/**
 * One collection passage. Its id is the reference as a slug, such as
 * "1-samuel-12-23" or "exodus-19-4-6". Clients send these ids to the server.
 */
function verses(
  book: string,
  chapterNumber: number,
  startVerse: number,
  endVerse = startVerse,
): PresetPassage {
  const slug = book.toLowerCase().replaceAll(" ", "-");
  const range =
    startVerse === endVerse ? `${startVerse}` : `${startVerse}-${endVerse}`;
  return {
    id: `${slug}-${chapterNumber}-${range}`,
    book,
    chapter: chapterNumber,
    startVerse,
    endVerse,
  };
}

const HUNDRED_VERSES_PASSAGES: readonly PresetPassage[] = [
  verses("Exodus", 19, 4, 6),
  verses("Deuteronomy", 6, 4, 5),
  verses("Joshua", 1, 7, 9),
  verses("1 Samuel", 12, 23),
  verses("1 Samuel", 15, 22),
  verses("2 Chronicles", 7, 14),
  verses("2 Chronicles", 16, 9),
  verses("Job", 19, 25, 27),
  verses("Job", 42, 5, 6),
  verses("Psalms", 16, 2, 3),
  verses("Psalms", 34, 8, 9),
  verses("Psalms", 37, 4, 7),
  verses("Psalms", 46, 10),
  verses("Psalms", 51, 10, 12),
  verses("Psalms", 84, 10),
  verses("Psalms", 103, 8, 12),
  verses("Psalms", 119, 11),
  verses("Psalms", 119, 105),
  verses("Proverbs", 3, 5, 6),
  verses("Isaiah", 1, 18),
  verses("Isaiah", 40, 6, 8),
  verses("Isaiah", 40, 28, 31),
  verses("Isaiah", 54, 2, 3),
  verses("Isaiah", 55, 1, 3),
  verses("Isaiah", 55, 8, 9),
  verses("Isaiah", 57, 15),
  verses("Isaiah", 66, 1, 2),
  verses("Jeremiah", 9, 23, 24),
  verses("Jeremiah", 29, 11, 13),
  verses("Jeremiah", 33, 3),
  verses("Lamentations", 3, 21, 23),
  verses("Joel", 2, 13),
  verses("Micah", 6, 8),
  verses("Habakkuk", 3, 17, 18),
  verses("Zephaniah", 3, 17),
  verses("Zechariah", 4, 6),
  verses("Malachi", 3, 10),
  verses("Matthew", 6, 19, 21),
  verses("Matthew", 6, 24),
  verses("Matthew", 6, 33, 34),
  verses("Matthew", 7, 7, 8),
  verses("Matthew", 7, 13, 14),
  verses("Matthew", 11, 28, 29),
  verses("Matthew", 22, 37, 39),
  verses("Matthew", 28, 18, 20),
  verses("Mark", 10, 43, 45),
  verses("Luke", 9, 23),
  verses("Luke", 9, 24, 25),
  verses("Luke", 10, 20),
  verses("Luke", 11, 13),
  verses("Luke", 12, 32),
  verses("Luke", 12, 48),
  verses("Luke", 14, 26),
  verses("Luke", 17, 10),
  verses("John", 1, 12),
  verses("John", 1, 14),
  verses("John", 3, 16),
  verses("John", 5, 44),
  verses("John", 6, 68, 69),
  verses("John", 8, 31, 32),
  verses("John", 10, 10, 11),
  verses("John", 10, 27, 30),
  verses("John", 12, 24, 25),
  verses("John", 13, 34, 35),
  verses("John", 14, 1, 3),
  verses("John", 14, 6),
  verses("John", 14, 27),
  verses("John", 15, 5),
  verses("John", 16, 33),
  verses("Acts", 1, 8),
  verses("Acts", 3, 19, 20),
  verses("Acts", 4, 12),
  verses("Acts", 20, 24),
  verses("Romans", 1, 16),
  verses("Romans", 2, 4),
  verses("Romans", 3, 23),
  verses("Romans", 5, 6, 10),
  verses("Romans", 6, 12, 13),
  verses("Romans", 6, 23),
  verses("Romans", 8, 1, 2),
  verses("Romans", 8, 15, 16),
  verses("Romans", 8, 28),
  verses("Romans", 8, 37, 39),
  verses("Romans", 10, 9, 10),
  verses("Romans", 12, 1, 2),
  verses("Romans", 13, 8),
  verses("Romans", 14, 8),
  verses("1 Corinthians", 1, 18),
  verses("1 Corinthians", 2, 2),
  verses("1 Corinthians", 2, 14),
  verses("1 Corinthians", 6, 19, 20),
  verses("1 Corinthians", 9, 22),
  verses("1 Corinthians", 9, 26, 27),
  verses("1 Corinthians", 10, 13),
  verses("1 Corinthians", 12, 18),
  verses("1 Corinthians", 13, 13),
  verses("1 Corinthians", 15, 58),
  verses("2 Corinthians", 3, 5),
  verses("2 Corinthians", 3, 17),
  verses("2 Corinthians", 4, 4),
  verses("2 Corinthians", 4, 7),
  verses("2 Corinthians", 4, 16, 18),
  verses("2 Corinthians", 5, 7),
  verses("2 Corinthians", 5, 14),
  verses("2 Corinthians", 5, 17),
  verses("2 Corinthians", 6, 14),
  verses("2 Corinthians", 7, 10),
  verses("2 Corinthians", 9, 7),
  verses("2 Corinthians", 11, 14),
  verses("2 Corinthians", 12, 9, 10),
  verses("Galatians", 1, 10),
  verses("Galatians", 2, 20),
  verses("Galatians", 5, 16, 17),
  verses("Galatians", 5, 22, 23),
  verses("Galatians", 6, 2),
  verses("Galatians", 6, 7, 9),
  verses("Galatians", 6, 14),
  verses("Ephesians", 1, 3),
  verses("Ephesians", 2, 8, 10),
  verses("Ephesians", 2, 14),
  verses("Ephesians", 3, 16, 21),
  verses("Ephesians", 4, 11, 12),
  verses("Ephesians", 4, 22, 24),
  verses("Ephesians", 5, 1, 2),
  verses("Ephesians", 5, 11),
  verses("Ephesians", 5, 15, 16),
  verses("Ephesians", 6, 10, 12),
  verses("Philippians", 1, 6),
  verses("Philippians", 1, 21),
  verses("Philippians", 2, 1, 11),
  verses("Philippians", 2, 13),
  verses("Philippians", 3, 7, 8),
  verses("Philippians", 3, 13, 14),
  verses("Philippians", 4, 6, 7),
  verses("Philippians", 4, 8),
  verses("Philippians", 4, 19),
  verses("Colossians", 3, 1, 2),
  verses("1 Thessalonians", 5, 16, 18),
  verses("1 Timothy", 6, 6, 8),
  verses("2 Timothy", 1, 7),
  verses("2 Timothy", 1, 12),
  verses("2 Timothy", 2, 3, 4),
  verses("2 Timothy", 2, 21),
  verses("2 Timothy", 3, 16, 17),
  verses("2 Timothy", 4, 6, 8),
  verses("Hebrews", 4, 12),
  verses("Hebrews", 4, 15, 16),
  verses("Hebrews", 10, 23, 25),
  verses("Hebrews", 11, 1),
  verses("Hebrews", 11, 6),
  verses("Hebrews", 12, 1, 2),
  verses("Hebrews", 12, 4),
  verses("Hebrews", 12, 11),
  verses("James", 4, 7),
  verses("1 Peter", 1, 18, 19),
  verses("1 Peter", 2, 9),
  verses("1 Peter", 2, 11, 12),
  verses("1 Peter", 2, 21),
  verses("1 Peter", 3, 15, 16),
  verses("1 Peter", 4, 7, 8),
  verses("1 Peter", 4, 10),
  verses("1 Peter", 5, 6, 7),
  verses("1 Peter", 5, 8, 9),
  verses("2 Peter", 3, 8, 9),
  verses("1 John", 1, 9),
  verses("1 John", 2, 15, 16),
  verses("1 John", 3, 16),
  verses("1 John", 4, 4),
  verses("1 John", 4, 17, 19),
  verses("1 John", 5, 3),
  verses("1 John", 5, 13, 15),
  verses("Revelation", 3, 20),
];

export const HUNDRED_VERSES_PRESET_ID =
  "100-verses-every-christian-should-know";

const hundredVerses: CollectionPreset = {
  kind: "collection",
  id: HUNDRED_VERSES_PRESET_ID,
  title: "Over 100 Verses Every Christian Should Know",
  description:
    "Passages to memorize one at a time, in order. Start the whole list, or pick the ones you want.",
  passages: HUNDRED_VERSES_PASSAGES,
};

function chapter(
  id: string,
  book: string,
  chapterNumber: number,
  group: ChapterPresetGroup,
  title?: string,
): ChapterPreset {
  const display = book === "Psalms" ? "Psalm" : book;
  return {
    kind: "chapter",
    id,
    title: title ?? `${display} ${chapterNumber}`,
    book,
    startChapter: chapterNumber,
    endChapter: chapterNumber,
    group,
  };
}

function passage(
  id: string,
  title: string,
  book: string,
  chapterNumber: number,
  startVerse: number,
  endVerse: number,
  group: ChapterPresetGroup,
): ChapterPreset {
  return {
    kind: "chapter",
    id,
    title,
    book,
    startChapter: chapterNumber,
    endChapter: chapterNumber,
    startVerse,
    endVerse,
    group,
  };
}

const CHAPTER_PRESETS: readonly ChapterPreset[] = [
  chapter("psalm-1", "Psalms", 1, "Psalms"),
  chapter("psalm-8", "Psalms", 8, "Psalms"),
  chapter("psalm-16", "Psalms", 16, "Psalms"),
  chapter("psalm-23", "Psalms", 23, "Psalms"),
  chapter("psalm-32", "Psalms", 32, "Psalms"),
  chapter("psalm-51", "Psalms", 51, "Psalms"),
  chapter("psalm-73", "Psalms", 73, "Psalms"),
  chapter("psalm-139", "Psalms", 139, "Psalms"),
  chapter("isaiah-40", "Isaiah", 40, "Prophets"),
  {
    kind: "chapter",
    id: "matthew-5-7",
    title: "Sermon on the Mount",
    book: "Matthew",
    startChapter: 5,
    endChapter: 7,
    group: "Gospels",
  },
  passage(
    "matthew-6-9-13",
    "The Lord's Prayer",
    "Matthew",
    6,
    9,
    13,
    "Gospels",
  ),
  chapter("john-15", "John", 15, "Gospels"),
  chapter("romans-8", "Romans", 8, "Letters"),
  passage(
    "romans-8-28-39",
    "More than conquerors",
    "Romans",
    8,
    28,
    39,
    "Letters",
  ),
  chapter("romans-12", "Romans", 12, "Letters"),
  chapter("1-corinthians-13", "1 Corinthians", 13, "Letters"),
  chapter("2-corinthians-4", "2 Corinthians", 4, "Letters"),
  chapter("2-timothy-1", "2 Timothy", 1, "Letters"),
  chapter("2-timothy-2", "2 Timothy", 2, "Letters"),
  chapter("2-timothy-3", "2 Timothy", 3, "Letters"),
  chapter("2-timothy-4", "2 Timothy", 4, "Letters"),
  chapter("philippians-2", "Philippians", 2, "Letters"),
  passage(
    "philippians-2-5-11",
    "The Christ Hymn",
    "Philippians",
    2,
    5,
    11,
    "Letters",
  ),
  chapter("philippians-3", "Philippians", 3, "Letters"),
  chapter("philippians-4", "Philippians", 4, "Letters"),
  chapter("hebrews-11", "Hebrews", 11, "Letters"),
];

export const MEMORY_PRESETS: readonly MemoryPreset[] = [
  hundredVerses,
  ...CHAPTER_PRESETS,
];

export function collectionPresets(): CollectionPreset[] {
  return MEMORY_PRESETS.filter((preset) => preset.kind === "collection");
}

export function chapterPresets(): ChapterPreset[] {
  return MEMORY_PRESETS.filter((preset) => preset.kind === "chapter");
}

export function getMemoryPreset(id: string): MemoryPreset | undefined {
  return MEMORY_PRESETS.find((preset) => preset.id === id);
}

export function displayPresetBook(book: string): string {
  return book === "Psalms" ? "Psalm" : book;
}

export function formatPresetPassage(passage: PresetPassage): string {
  return formatVerseRef(passage);
}

/** The preset's verse bounds, or `null` when it is whole chapters. */
export function chapterPresetRange(preset: ChapterPreset): PassageRange | null {
  if (preset.startVerse === undefined && preset.endVerse === undefined) {
    return null;
  }
  return {
    book: preset.book,
    startChapter: preset.startChapter,
    startVerse: preset.startVerse ?? 1,
    endChapter: preset.endChapter,
    endVerse:
      preset.endVerse ??
      getChapterVerseCount(preset.book, preset.endChapter) ??
      0,
  };
}

/** "Psalm 23", "Matthew 5–7", "Matthew 6:9–13". */
export function formatChapterRange(preset: ChapterPreset): string {
  const range = chapterPresetRange(preset);
  if (range) return formatPassageRange(range);
  const book = displayPresetBook(preset.book);
  if (preset.startChapter === preset.endChapter) {
    return `${book} ${preset.startChapter}`;
  }
  return `${book} ${preset.startChapter}\u2013${preset.endChapter}`;
}

/** What the Memorize sheet opens for a passage preset. */
export function chapterPresetTarget(preset: ChapterPreset): MemorizeTarget {
  const range = chapterPresetRange(preset);
  if (range) {
    return {
      kind: "spans",
      spans: rangeChapterSpans(range) ?? [],
      presetId: preset.id,
    };
  }
  return {
    kind: "chapters",
    book: preset.book,
    startChapter: preset.startChapter,
    endChapter: preset.endChapter,
    presetId: preset.id,
  };
}

export function chapterPresetScope(preset: ChapterPreset): FullScope {
  return {
    books: [preset.book],
    chapterRanges: [
      {
        book: preset.book,
        startChapter: preset.startChapter,
        endChapter: preset.endChapter,
      },
    ],
    tags: [],
    tagMatchMode: "any",
  };
}

export function chapterPresetVerseCount(preset: ChapterPreset): number {
  const range = chapterPresetRange(preset);
  if (range) return rangeVerseCount(range) ?? 0;
  let total = 0;
  for (
    let chapterNumber = preset.startChapter;
    chapterNumber <= preset.endChapter;
    chapterNumber++
  ) {
    total += getChapterVerseCount(preset.book, chapterNumber) ?? 0;
  }
  return total;
}

/**
 * Passages to put in a pack. Omitting ids, or naming every passage, means the
 * whole collection (catalog order). A proper subset stays in catalog order.
 */
export function passagesForCollectionStart(
  preset: CollectionPreset,
  passageIds: readonly string[] | undefined,
): { passages: PresetPassage[]; full: boolean } {
  if (!passageIds || passageIds.length === 0) {
    return { passages: [...preset.passages], full: true };
  }
  const wanted = new Set(passageIds);
  const unknown = passageIds.filter(
    (id) => !preset.passages.some((passage) => passage.id === id),
  );
  if (unknown.length > 0) {
    throw new Error("Unknown passage in this preset");
  }
  const passages = preset.passages.filter((passage) => wanted.has(passage.id));
  return {
    passages,
    full: passages.length === preset.passages.length,
  };
}
