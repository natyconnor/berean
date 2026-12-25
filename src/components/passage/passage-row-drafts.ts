import { createContext, useContext } from "react";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { isChapterDraft, type PersistableDraft } from "@/lib/note-draft";
import type { Id } from "../../../convex/_generated/dataModel";
import type {
  EditComposerAtAnchor,
  NewDraftAtAnchor,
  SavedEditOverride,
} from "./hooks/passage-note-editors";
import { editorsInSpan } from "./hooks/passage-note-groups";
import { verseSpanOfItem, type VerseItem } from "./passage-verse-items";

/*
 * Drafts change on every keystroke, and so does every map built from them.
 * Each row takes its own part from `RowDraftsContext`, past the list, and
 * `sameRowProps` compares that part by content, so typing re-renders the row
 * being edited and no other.
 */

/** The unfinished writing one verse row or open block shows. */
export interface RowDrafts {
  /** New-note editors anchored on its verses. */
  newDrafts: NewDraftAtAnchor[];
  /** Saved notes being edited, anchored on its verses. */
  editComposers: EditComposerAtAnchor[];
  /** Edits in progress on its notes. */
  savedEditOverrides: Map<Id<"notes">, SavedEditOverride>;
  /** Saved drafts that cover its verses or edit its notes. */
  drafts: PersistableDraft[];
}

const NO_ROW_DRAFTS: RowDrafts = {
  newDrafts: [],
  editComposers: [],
  savedEditOverrides: new Map(),
  drafts: [],
};

/** Each row's drafts (`draftsByRow`), as they are now. */
export const RowDraftsContext = createContext<
  ReadonlyMap<VerseItem, RowDrafts>
>(new Map());

export function useRowDrafts(item: VerseItem): RowDrafts {
  return useContext(RowDraftsContext).get(item) ?? NO_ROW_DRAFTS;
}

function notesOfItem(item: VerseItem): NoteWithRef[] {
  if (item.kind === "single")
    return [...item.singleNotes, ...item.passageNotes];
  return [
    ...item.passageNotes,
    ...item.closedPassageGroups.flatMap((group) => group.notes),
    ...[...item.singleNotesByVerse.values()].flat(),
  ];
}

/** Each row's drafts. A row without any is left out. */
export function draftsByRow(
  items: readonly VerseItem[],
  chapter: {
    newDraftsByAnchor: ReadonlyMap<number, NewDraftAtAnchor[]>;
    editComposersByAnchor: ReadonlyMap<number, EditComposerAtAnchor[]>;
    savedEditOverrides: ReadonlyMap<Id<"notes">, SavedEditOverride>;
    chapterDrafts: readonly PersistableDraft[];
  },
): Map<VerseItem, RowDrafts> {
  const rows = new Map<VerseItem, RowDrafts>();
  const verseDrafts = chapter.chapterDrafts.filter(
    (draft) => !isChapterDraft(draft),
  );
  if (
    verseDrafts.length === 0 &&
    chapter.newDraftsByAnchor.size === 0 &&
    chapter.editComposersByAnchor.size === 0
  ) {
    return rows;
  }
  for (const item of items) {
    const span = verseSpanOfItem(item);
    const noteIds = new Set<string>(
      notesOfItem(item).map((note) => note.noteId),
    );
    const row: RowDrafts = {
      newDrafts: editorsInSpan(chapter.newDraftsByAnchor, span),
      editComposers: editorsInSpan(chapter.editComposersByAnchor, span),
      savedEditOverrides: new Map(
        [...chapter.savedEditOverrides].filter(([id]) => noteIds.has(id)),
      ),
      drafts: verseDrafts.filter(
        ({ noteId, verseRef }) =>
          (noteId !== undefined && noteIds.has(noteId)) ||
          (verseRef.startVerse <= span.endVerse &&
            verseRef.endVerse >= span.startVerse),
      ),
    };
    if (
      row.newDrafts.length > 0 ||
      row.editComposers.length > 0 ||
      row.savedEditOverrides.size > 0 ||
      row.drafts.length > 0
    ) {
      rows.set(item, row);
    }
  }
  return rows;
}

/** Row props that hold drafts: plain data, rebuilt on every keystroke. */
const DRAFT_PROPS: ReadonlySet<string> = new Set([
  "draftsForThisAnchor",
  "editComposersForThisAnchor",
  "draftsForAnchor",
  "editComposersForAnchor",
  "savedEditOverrides",
  "drafts",
]);

function sameDraftData(a: unknown, b: unknown): boolean {
  const text = (value: unknown) =>
    JSON.stringify(value instanceof Map ? [...value] : value);
  return text(a) === text(b);
}

/** `memo` comparison for rows: drafts by content, everything else by identity. */
export function sameRowProps<P extends object>(prev: P, next: P): boolean {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  return [...keys].every((key) => {
    const before = prev[key as keyof P];
    const after = next[key as keyof P];
    return (
      Object.is(before, after) ||
      (DRAFT_PROPS.has(key) && sameDraftData(before, after))
    );
  });
}
