import type { NoteWithRef } from "@/components/notes/model/note-model";
import type { Id } from "../../../convex/_generated/dataModel";
import type { EsvVerse, EsvVerseHeading } from "../../../shared/esv-api";
import {
  passageNotesInBlock,
  spanHasVerse,
  type ExpandedPassageRange,
  type PassageNoteGroup,
  type VerseSpan,
} from "./hooks/passage-note-groups";

/** What the reader draws, top to bottom: a verse row, or an open block. */
export type VerseItem =
  | {
      kind: "single";
      verseNumber: number;
      text: string;
      heading?: string;
      subheading?: string;
      midHeadings?: EsvVerseHeading[];
      singleNotes: NoteWithRef[];
      passageNotes: NoteWithRef[];
    }
  | {
      kind: "passageGroup";
      anchorVerse: number;
      heading?: string;
      subheading?: string;
      verses: Array<{
        verseNumber: number;
        text: string;
        midHeadings?: EsvVerseHeading[];
      }>;
      /** Passage notes shown in full. */
      passageNotes: NoteWithRef[];
      /** Closed passage groups that start in the block, shown as pills. */
      closedPassageGroups: PassageNoteGroup[];
      singleNotesByVerse: Map<number, NoteWithRef[]>;
    };

/** The first and last verse an item shows. */
export function verseSpanOfItem(item: VerseItem): VerseSpan {
  if (item.kind === "single") {
    return { startVerse: item.verseNumber, endVerse: item.verseNumber };
  }
  return {
    startVerse: item.anchorVerse,
    endVerse: item.verses.at(-1)?.verseNumber ?? item.anchorVerse,
  };
}

/** Every verse drawn inside an open block. */
export function versesInBlocks(
  blocks: readonly ExpandedPassageRange[],
): Set<number> {
  const verses = new Set<number>();
  for (const block of blocks) {
    for (let verse = block.startVerse; verse <= block.endVerse; verse++) {
      verses.add(verse);
    }
  }
  return verses;
}

/**
 * Headings printed partway through a verse. Editorial section headings (____)
 * follow the Headers toggle. Crossway subheadings — Psalm 119 letters, Song
 * speakers, psalm titles — stay on; they are part of the printed ESV text the
 * reader expects to always see.
 */
function shownMidHeadings(
  verse: EsvVerse,
  showSectionHeaders: boolean,
): EsvVerseHeading[] | undefined {
  if (!verse.midHeadings || verse.midHeadings.length === 0) return undefined;
  if (showSectionHeaders) return verse.midHeadings;
  const subheadings = verse.midHeadings.filter(
    (heading) => heading.variant === "sub",
  );
  return subheadings.length > 0 ? subheadings : undefined;
}

interface VerseItemsInput {
  verses: readonly EsvVerse[];
  /** The open blocks. Verses inside one are drawn there, not as rows. */
  blocks: readonly ExpandedPassageRange[];
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  openPassageKeys: ReadonlySet<number>;
  editingNoteIds: ReadonlySet<Id<"notes">>;
  showSectionHeaders: boolean;
}

/** The rows and open blocks for a chapter, in verse order. */
export function buildVerseItems({
  verses,
  blocks,
  singleVerseNotes,
  passageNotesByAnchor,
  openPassageKeys,
  editingNoteIds,
  showSectionHeaders,
}: VerseItemsInput): VerseItem[] {
  const groupedVerses = versesInBlocks(blocks);
  const blockByAnchor = new Map(
    blocks.map((block) => [block.anchorVerse, block]),
  );

  function blockItem(block: ExpandedPassageRange): VerseItem {
    const blockVerses = verses.filter((verse) =>
      spanHasVerse(block, verse.number),
    );
    const singleNotesByVerse = new Map<number, NoteWithRef[]>();
    for (const { number } of blockVerses) {
      const notes = singleVerseNotes.get(number);
      if (notes && notes.length > 0) singleNotesByVerse.set(number, notes);
    }
    const passageNotes = passageNotesInBlock(
      block,
      passageNotesByAnchor,
      openPassageKeys,
      editingNoteIds,
    );
    return {
      kind: "passageGroup",
      anchorVerse: block.anchorVerse,
      heading: showSectionHeaders
        ? blockVerses.find((verse) => verse.heading)?.heading
        : undefined,
      subheading: blockVerses.find((verse) => verse.subheading)?.subheading,
      verses: blockVerses.map((verse) => ({
        verseNumber: verse.number,
        text: verse.text,
        midHeadings: shownMidHeadings(verse, showSectionHeaders),
      })),
      passageNotes: passageNotes.shown,
      closedPassageGroups: passageNotes.closed,
      singleNotesByVerse,
    };
  }

  return verses.flatMap((verse): VerseItem[] => {
    if (groupedVerses.has(verse.number)) {
      const block = blockByAnchor.get(verse.number);
      return block ? [blockItem(block)] : [];
    }
    return [
      {
        kind: "single",
        verseNumber: verse.number,
        text: verse.text,
        heading: showSectionHeaders ? verse.heading : undefined,
        subheading: verse.subheading,
        midHeadings: shownMidHeadings(verse, showSectionHeaders),
        singleNotes: singleVerseNotes.get(verse.number) ?? [],
        passageNotes: passageNotesByAnchor.get(verse.number) ?? [],
      },
    ];
  });
}
