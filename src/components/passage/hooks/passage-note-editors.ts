import type { Id } from "../../../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  newDraftClientKey,
  parseNewDraftClientKey,
  snapshotFromDraft,
  type PersistableDraft,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import { isInPlaceGroupRetarget } from "@/components/passage/draft-retarget-presence";

/*
 * The note editors open on a passage, and the rules for changing them.
 *
 * `usePassageNotesUiState` keeps this list in a reducer: every open, close,
 * retarget and dirty change goes through `passageNoteEditorsReducer`, so the
 * rules can be tested without rendering. `editorViews` derives the per-anchor
 * maps the passage view renders from.
 */

export type NewDraftSnapshot = {
  body: string;
  tags: string[];
  noteBody?: NoteBody;
};

export type EditorSlot =
  | {
      kind: "new";
      editorKey: string;
      verseRef: VerseRef;
      snapshot?: NewDraftSnapshot;
      draftClientKey?: string;
      /** False for an editor reopened from a saved draft. */
      autoFocus?: boolean;
    }
  | {
      kind: "edit";
      noteId: Id<"notes">;
      verseRef: VerseRef;
      originalVerseRef: VerseRef;
      snapshot?: NewDraftSnapshot;
      savedBaseline: SavedNoteBaseline;
    };

export interface NewDraftAtAnchor {
  editorKey: string;
  verseRef: VerseRef;
  snapshot?: NewDraftSnapshot;
  draftClientKey?: string;
  autoFocus?: boolean;
}

export interface EditComposerAtAnchor {
  noteId: Id<"notes">;
  editorKey: string;
  verseRef: VerseRef;
  originalVerseRef: VerseRef;
  snapshot?: NewDraftSnapshot;
  savedBaseline?: SavedNoteBaseline;
}

export interface SavedEditOverride {
  verseRef: VerseRef;
  snapshot?: NewDraftSnapshot;
  rangeDirty: boolean;
  savedBaseline?: SavedNoteBaseline;
}

export type FocusTarget =
  | { kind: "verse"; verseNumber: number }
  | {
      kind: "passage";
      anchorVerse: number;
      startVerse: number;
      endVerse: number;
    };

export function editorKey(slot: EditorSlot): string {
  return slot.kind === "new" ? slot.editorKey : editEditorKey(slot.noteId);
}

export function editEditorKey(noteId: Id<"notes">): string {
  return `edit:${noteId}`;
}

export function verseRefsMatch(a: VerseRef, b: VerseRef): boolean {
  return (
    a.book === b.book &&
    a.chapter === b.chapter &&
    a.startVerse === b.startVerse &&
    a.endVerse === b.endVerse
  );
}

/** No-op (null) when a new slot already points at this span. */
export function allocateNewEditorKey(
  ref: VerseRef,
  editors: ReadonlyMap<string, EditorSlot>,
): string | null {
  for (const slot of editors.values()) {
    if (slot.kind === "new" && verseRefsMatch(slot.verseRef, ref)) return null;
  }
  const base = `new:${ref.startVerse}:${ref.endVerse}`;
  if (!editors.has(base)) return base;
  let suffix = 2;
  while (editors.has(`${base}:${suffix}`)) suffix += 1;
  return `${base}:${suffix}`;
}

export function findNewDraftKey(
  editors: ReadonlyMap<string, EditorSlot>,
  verseRef: VerseRef,
): string | null {
  for (const [key, slot] of editors) {
    if (slot.kind === "new" && verseRefsMatch(slot.verseRef, verseRef)) {
      return key;
    }
  }
  return null;
}

export function targetMatchesEditorSlot(
  target: FocusTarget,
  slot: EditorSlot,
): boolean {
  if (target.kind === "verse") {
    return (
      slot.verseRef.startVerse === target.verseNumber &&
      slot.verseRef.endVerse === target.verseNumber
    );
  }

  return (
    slot.verseRef.startVerse === target.anchorVerse &&
    (slot.verseRef.endVerse > slot.verseRef.startVerse || slot.kind === "edit")
  );
}

export interface PassageNoteEditors {
  /** Open editors by key: `new:<start>:<end>[:n]` or `edit:<noteId>`. */
  editors: ReadonlyMap<string, EditorSlot>;
  /** Editors with unsaved changes. They survive click-away and Focus mode. */
  dirty: ReadonlySet<string>;
  /** The editor whose span the learner is dragging to a new range. */
  retargetingKey: string | null;
  /** That retarget moves a passage group in place (multi-verse to multi-verse). */
  inPlaceRetarget: boolean;
}

export const NO_NOTE_EDITORS: PassageNoteEditors = {
  editors: new Map(),
  dirty: new Set(),
  retargetingKey: null,
  inPlaceRetarget: false,
};

export type PassageNoteEditorsAction =
  /** Open a new-note editor on `ref`, unless one is already open there. */
  | {
      type: "openNew";
      ref: VerseRef;
      /** The span it opens on: a saved draft's, when one matched `ref`. */
      verseRef: VerseRef;
      snapshot?: NewDraftSnapshot;
      draftClientKey?: string;
    }
  /** Open an edit editor, dirty when its saved draft differs from the note. */
  | {
      type: "openEdit";
      slot: Extract<EditorSlot, { kind: "edit" }>;
      dirty: boolean;
    }
  /**
   * Reopen saved new-note drafts. `replace` drops the open editors first (the
   * chapter changed).
   */
  | { type: "hydrate"; drafts: readonly PersistableDraft[]; replace: boolean }
  | {
      type: "retarget";
      key: string;
      nextRef: VerseRef;
      snapshot: NewDraftSnapshot;
    }
  | { type: "setDirty"; key: string; dirty: boolean }
  | { type: "remove"; keys: readonly string[] }
  | { type: "closeAll" }
  /** Click-away: close every editor without unsaved changes. */
  | { type: "keepDirty" }
  /** Focus mode: keep the editors on `target`, and any with unsaved changes. */
  | { type: "focusOn"; target: FocusTarget };

function withoutRetarget(state: PassageNoteEditors): PassageNoteEditors {
  return { ...state, retargetingKey: null, inPlaceRetarget: false };
}

/** The editors Focus mode keeps on `target`. */
export function focusEditors(
  state: PassageNoteEditors,
  target: FocusTarget,
): PassageNoteEditors {
  const editors = new Map<string, EditorSlot>();
  for (const [key, slot] of state.editors) {
    if (targetMatchesEditorSlot(target, slot) || state.dirty.has(key)) {
      editors.set(key, slot);
    }
  }
  const dirty = new Set<string>();
  for (const key of state.dirty) {
    if (editors.has(key)) dirty.add(key);
  }
  return { ...state, editors, dirty };
}

export function passageNoteEditorsReducer(
  state: PassageNoteEditors,
  action: PassageNoteEditorsAction,
): PassageNoteEditors {
  switch (action.type) {
    case "openNew": {
      const key = allocateNewEditorKey(action.ref, state.editors);
      if (!key) return state;
      const { verseRef } = action;
      const editors = new Map(state.editors);
      editors.set(key, {
        kind: "new",
        editorKey: key,
        verseRef,
        snapshot: action.snapshot,
        draftClientKey:
          action.draftClientKey ??
          newDraftClientKey(verseRef.book, verseRef.chapter, key),
      });
      return { ...state, editors };
    }
    case "openEdit": {
      const key = editorKey(action.slot);
      if (state.editors.has(key)) return state;
      const editors = new Map(state.editors);
      editors.set(key, action.slot);
      if (!action.dirty || state.dirty.has(key)) return { ...state, editors };
      return { ...state, editors, dirty: new Set(state.dirty).add(key) };
    }
    case "hydrate": {
      const editors = new Map<string, EditorSlot>(
        action.replace ? [] : state.editors,
      );
      for (const draft of action.drafts) {
        const parsed = parseNewDraftClientKey(draft.clientKey);
        if (!parsed) continue;
        const key =
          allocateNewEditorKey(draft.verseRef, editors) ?? parsed.editorKey;
        if (editors.has(key)) continue;
        editors.set(key, {
          kind: "new",
          editorKey: key,
          verseRef: draft.verseRef,
          snapshot: snapshotFromDraft(draft),
          draftClientKey: draft.clientKey,
          autoFocus: false,
        });
      }
      return { ...state, editors };
    }
    case "retarget": {
      const { key, nextRef, snapshot } = action;
      const current = state.editors.get(key);
      if (!current || verseRefsMatch(current.verseRef, nextRef)) return state;
      const editors = new Map(state.editors);
      editors.set(
        key,
        current.kind === "new"
          ? {
              kind: "new",
              editorKey: current.editorKey,
              verseRef: nextRef,
              snapshot,
              draftClientKey: current.draftClientKey,
            }
          : {
              kind: "edit",
              noteId: current.noteId,
              verseRef: nextRef,
              originalVerseRef: current.originalVerseRef,
              snapshot,
              savedBaseline: current.savedBaseline,
            },
      );
      return {
        ...state,
        editors,
        retargetingKey: key,
        inPlaceRetarget: isInPlaceGroupRetarget(current.verseRef, nextRef),
      };
    }
    case "setDirty": {
      if (state.dirty.has(action.key) === action.dirty) return state;
      const dirty = new Set(state.dirty);
      if (action.dirty) dirty.add(action.key);
      else dirty.delete(action.key);
      return { ...state, dirty };
    }
    case "remove": {
      const keys = action.keys.filter(
        (key) => state.editors.has(key) || state.dirty.has(key),
      );
      const clearsRetarget =
        state.retargetingKey !== null &&
        action.keys.includes(state.retargetingKey);
      if (keys.length === 0 && !clearsRetarget) return state;
      const editors = new Map(state.editors);
      const dirty = new Set(state.dirty);
      for (const key of keys) {
        editors.delete(key);
        dirty.delete(key);
      }
      const next = { ...state, editors, dirty };
      return clearsRetarget ? withoutRetarget(next) : next;
    }
    case "closeAll":
      return NO_NOTE_EDITORS;
    case "keepDirty": {
      if (state.dirty.size === 0) return NO_NOTE_EDITORS;
      const editors = new Map<string, EditorSlot>();
      for (const [key, slot] of state.editors) {
        if (state.dirty.has(key)) editors.set(key, slot);
      }
      const next = { ...state, editors };
      return state.retargetingKey !== null &&
        state.dirty.has(state.retargetingKey)
        ? next
        : withoutRetarget(next);
    }
    case "focusOn":
      return focusEditors(state, action.target);
  }
}

function pushToAnchor<T>(map: Map<number, T[]>, anchor: number, entry: T) {
  const list = map.get(anchor);
  if (list) list.push(entry);
  else map.set(anchor, [entry]);
}

/** What the passage view renders from the open editors. */
export function editorViews(editors: ReadonlyMap<string, EditorSlot>) {
  const editingNoteIds = new Set<Id<"notes">>();
  const newDraftsByAnchor = new Map<number, NewDraftAtAnchor[]>();
  const editComposersByAnchor = new Map<number, EditComposerAtAnchor[]>();
  const savedEditOverrides = new Map<Id<"notes">, SavedEditOverride>();
  /** Every verse an open editor covers. */
  const draftCoveredVerses = new Set<number>();
  /** Verses covered by a multi-verse editor. */
  const passageDraftVerses = new Set<number>();

  for (const slot of editors.values()) {
    const { verseRef } = slot;
    const anchor = verseRef.startVerse;
    const isRange = verseRef.startVerse !== verseRef.endVerse;
    for (let verse = verseRef.startVerse; verse <= verseRef.endVerse; verse++) {
      draftCoveredVerses.add(verse);
      if (isRange) passageDraftVerses.add(verse);
    }
    if (slot.kind === "new") {
      pushToAnchor(newDraftsByAnchor, anchor, {
        editorKey: slot.editorKey,
        verseRef,
        snapshot: slot.snapshot,
        draftClientKey: slot.draftClientKey,
        autoFocus: slot.autoFocus,
      });
      continue;
    }
    editingNoteIds.add(slot.noteId);
    pushToAnchor(editComposersByAnchor, anchor, {
      noteId: slot.noteId,
      editorKey: editorKey(slot),
      verseRef,
      originalVerseRef: slot.originalVerseRef,
      snapshot: slot.snapshot,
      savedBaseline: slot.savedBaseline,
    });
    savedEditOverrides.set(slot.noteId, {
      verseRef,
      snapshot: slot.snapshot,
      rangeDirty: !verseRefsMatch(verseRef, slot.originalVerseRef),
      savedBaseline: slot.savedBaseline,
    });
  }

  return {
    editingNoteIds,
    newDraftsByAnchor,
    editComposersByAnchor,
    savedEditOverrides,
    draftCoveredVerses,
    passageDraftVerses,
  };
}
