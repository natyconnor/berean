import type { NoteWithRef } from "@/components/notes/model/note-model";
import {
  formatVerseRange,
  formatVerseRef,
  unionVerseRefs,
} from "@/lib/verse-ref-utils";
import { cn } from "@/lib/utils";

import type { PassageNoteGroup, VerseSpan } from "../hooks/passage-note-groups";
import { PassageNotesPill } from "../passage-notes-bubble";
import { VerseNotesPill } from "../verse-notes";

interface OpenPassagePillsProps {
  verses: Array<{ verseNumber: number; notes: NoteWithRef[]; isOpen: boolean }>;
  passageGroups: PassageNoteGroup[];
  /** Notes are open in the block, so opening another passage closes them. */
  switchesPassage: boolean;
  onToggleVerse: (verseNumber: number) => void;
  onOpenPassage: (anchorVerse: number) => void;
  /** The verses a pointed-at or focused pill is about; null when it ends. */
  onPointAt: (span: VerseSpan | null, passageAnchor?: number) => void;
}

/**
 * The other notes that start inside an open passage. A verse pill shows its
 * notes beside the passage's; a passage pill goes to that passage.
 */
export function OpenPassagePills({
  verses,
  passageGroups,
  switchesPassage,
  onToggleVerse,
  onOpenPassage,
  onPointAt,
}: OpenPassagePillsProps) {
  const pointHandlers = (span: VerseSpan, passageAnchor?: number) => ({
    onMouseEnter: () => onPointAt(span, passageAnchor),
    onMouseLeave: () => onPointAt(null),
    onFocus: () => onPointAt(span, passageAnchor),
    onBlur: () => onPointAt(null),
  });

  return (
    <div className="flex shrink-0 flex-col items-center gap-2 pt-0.5">
      {verses.map(({ verseNumber, notes, isOpen }) => (
        <div
          key={`verse-${verseNumber}`}
          className="flex flex-col items-center gap-0.5"
          {...pointHandlers({ startVerse: verseNumber, endVerse: verseNumber })}
        >
          <span
            className={cn(
              "text-[9px] font-semibold tabular-nums leading-none",
              isOpen ? "text-foreground" : "text-muted-foreground",
            )}
          >
            v{verseNumber}
          </span>
          <VerseNotesPill
            count={notes.length}
            toggle={{ verseNumber, isOpen }}
            onClick={() => onToggleVerse(verseNumber)}
          />
        </div>
      ))}
      {passageGroups.map(({ anchorVerse, notes }) => {
        const span = unionVerseRefs(notes.map((note) => note.verseRef));
        if (!span) return null;
        const reference = formatVerseRef(span);
        return (
          <div
            key={`passage-${anchorVerse}`}
            className="flex flex-col items-center gap-0.5"
            {...pointHandlers(span, anchorVerse)}
          >
            <span className="text-[9px] font-semibold text-amber-700 tabular-nums leading-none dark:text-[var(--cl-passage-ink)]">
              {formatVerseRange(span)}
            </span>
            <PassageNotesPill
              count={notes.length}
              verseRefLabel={reference}
              action={`${switchesPassage ? "Switch to" : "Open"} ${reference}`}
              onClick={() => onOpenPassage(anchorVerse)}
            />
          </div>
        );
      })}
    </div>
  );
}
