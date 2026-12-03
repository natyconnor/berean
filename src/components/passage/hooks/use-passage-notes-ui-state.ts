import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { useVerseSelection } from "@/hooks/use-verse-selection";
import { logInteraction } from "@/lib/dev-log";
import { getChapterVerseCount } from "@/lib/bible-verse-counts";
import type { NoteBody } from "@/lib/note-inline-content";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  draftHasLocalEdits,
  editDraftClientKey,
  editDraftHasChanges,
  isChapterDraft,
  markDraftForDiscard,
  newDraftClientKey,
  newDraftsToOpen,
  parseNewDraftClientKey,
  readLocalDraft,
  shouldCloseForRemoteDone,
  snapshotFromDraft,
  spanKeyForRef,
  type PersistableDraft,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import {
  openPassageAnchorsIntersectingRange,
  type NoteWithRef,
} from "@/components/notes/model/note-model";
import { isInPlaceGroupRetarget } from "@/components/passage/draft-retarget-presence";

type PassageViewMode = "compose" | "read";

interface UsePassageNotesUiStateOptions {
  book: string;
  chapter: number;
  viewMode: PassageViewMode;
  /** Parent passage view mode setter; used when switching modes clears notes UI state. */
  setViewMode: (next: PassageViewMode) => void;
  isFocusMode: boolean;
  singleVerseNotes: Map<number, NoteWithRef[]>;
  passageNotesByAnchor: Map<number, NoteWithRef[]>;
  verseToPassageAnchor: Map<number, number>;
  onSaveNewNote: (
    verseRef: VerseRef,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  onSaveEditNote: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
    verseRef?: VerseRef,
  ) => Promise<void>;
  onDeleteNote: (noteId: Id<"notes">) => Promise<void>;
  chapterDrafts?: PersistableDraft[];
  /** Server draft query has returned. Until then, keep opening as rows arrive. */
  chapterDraftsReady?: boolean;
  /** Server notes query has returned. F22 waits for this baseline. */
  chapterNotesReady?: boolean;
  userId?: string | null;
}

export type NewDraftSnapshot = {
  body: string;
  tags: string[];
  noteBody?: NoteBody;
};

export interface NewDraftAtAnchor {
  editorKey: string;
  verseRef: VerseRef;
  snapshot?: NewDraftSnapshot;
  draftClientKey?: string;
  autoFocus?: boolean;
}

export type EditorSlot =
  | {
      kind: "new";
      editorKey: string;
      verseRef: VerseRef;
      snapshot?: NewDraftSnapshot;
      draftClientKey?: string;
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

export interface ExpandedPassageRange {
  anchorVerse: number;
  startVerse: number;
  endVerse: number;
}

export type FocusTarget =
  | { kind: "verse"; verseNumber: number }
  | {
      kind: "passage";
      anchorVerse: number;
      startVerse: number;
      endVerse: number;
    };

export interface PassageNotesUiState {
  selectedVerses: Set<number>;
  passageDraftVerses: Set<number>;
  expandedPassageRanges: ExpandedPassageRange[];
  hasDirtyEditors: boolean;
  notifyEditorDirty: (key: string, isDirty: boolean) => void;
  hoveredVerse: number | null;
  hoveredSingleBubble: number | null;
  hoveredPassageBubble: number | null;
  openVerseKeys: Set<number>;
  openPassageKeys: Set<number>;
  openEditors: Map<string, EditorSlot>;
  currentFocusTarget: FocusTarget | null;
  editingNoteIds: Set<Id<"notes">>;
  newDraftsByAnchor: Map<number, NewDraftAtAnchor[]>;
  editComposersByAnchor: Map<number, EditComposerAtAnchor[]>;
  savedEditOverrides: Map<Id<"notes">, SavedEditOverride>;
  retargetingEditorKey: string | null;
  inPlaceRetargetActive: boolean;
  isPassageSelection: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  isDragging: boolean;
  isInSelection: (verseNumber: number) => boolean;
  handleVerseMouseDown: (verseNumber: number) => void;
  handleMouseEnter: (verseNumber: number) => void;
  handleMouseLeave: () => void;
  handleMouseUp: () => void;
  handleSingleBubbleMouseEnter: (verseNumber: number) => void;
  handleSingleBubbleMouseLeave: () => void;
  handlePassageBubbleMouseEnter: (verseNumber: number) => void;
  handlePassageBubbleMouseLeave: () => void;
  handleAddNote: (verseNumber: number) => void;
  handleSaveNew: (
    verseRef: VerseRef,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  retargetNewDraft: (
    editorKey: string,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  retargetEditNote: (
    noteId: Id<"notes">,
    nextRef: VerseRef,
    snapshot: NewDraftSnapshot,
  ) => void;
  handleSaveEdit: (
    noteId: Id<"notes">,
    body: NoteBody,
    tags: string[],
  ) => Promise<void>;
  handleDelete: (noteId: Id<"notes">) => Promise<void>;
  handleNoteDeleteCleanup: (
    noteId: Id<"notes">,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  handleClickAway: () => void;
  /** What Esc does: clear the selection and open notes, keeping any draft. */
  requestClearSelection: () => void;
  cancelEditor: (key: string) => void;
  openVerseNotes: (verseNumber: number) => void;
  closeVerseNotes: (verseNumber: number) => void;
  openPassageNotes: (verseNumber: number) => void;
  closePassageNotes: (verseNumber: number) => void;
  startEditingNote: (
    noteId: Id<"notes">,
    verseRef: VerseRef,
    verseNumber: number,
    isPassage: boolean,
  ) => void;
  startCreatingPassageNote: (verseRef: VerseRef) => void;
  handleEditorFocus: (key: string) => void;
  normalizeForFocusMode: () => void;
  setViewModeWithNotesReset: (next: PassageViewMode) => void;
}

export function editorKey(slot: EditorSlot): string {
  return slot.kind === "new" ? slot.editorKey : `edit:${slot.noteId}`;
}

function verseRefsMatch(a: VerseRef, b: VerseRef): boolean {
  return (
    a.book === b.book &&
    a.chapter === b.chapter &&
    a.startVerse === b.startVerse &&
    a.endVerse === b.endVerse
  );
}

function collectChapterNotes(
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): NoteWithRef[] {
  const notes: NoteWithRef[] = [];
  const seen = new Set<string>();
  for (const list of [singleVerseNotes, passageNotesByAnchor]) {
    for (const group of list.values()) {
      for (const note of group) {
        const id = String(note.noteId);
        if (seen.has(id)) continue;
        seen.add(id);
        notes.push(note);
      }
    }
  }
  return notes;
}

/** No-op (null) when a new slot already points at this span. */
function allocateNewEditorKey(
  ref: VerseRef,
  editors: Map<string, EditorSlot>,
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

function matchingNewDraft(
  drafts: PersistableDraft[] | undefined,
  ref: VerseRef,
): PersistableDraft | undefined {
  if (!drafts || drafts.length === 0) return undefined;
  const candidates = drafts.filter(
    (draft) => !draft.noteId && !isChapterDraft(draft),
  );
  const exact = candidates.filter((draft) =>
    verseRefsMatch(draft.verseRef, ref),
  );
  const pool =
    exact.length > 0
      ? exact
      : candidates.filter(
          (draft) =>
            draft.verseRef.book === ref.book &&
            draft.verseRef.chapter === ref.chapter &&
            draft.verseRef.startVerse === ref.startVerse,
        );
  if (pool.length === 0) return undefined;
  return pool.reduce((newest, draft) =>
    draft.updatedAt >= newest.updatedAt ? draft : newest,
  );
}

function findSavedNote(
  noteId: Id<"notes">,
  singleVerseNotes: Map<number, NoteWithRef[]>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): NoteWithRef | undefined {
  for (const notes of singleVerseNotes.values()) {
    const note = notes.find((entry) => entry.noteId === noteId);
    if (note) return note;
  }
  for (const notes of passageNotesByAnchor.values()) {
    const note = notes.find((entry) => entry.noteId === noteId);
    if (note) return note;
  }
  return undefined;
}

function baselineFromNote(
  note: NoteWithRef | undefined,
  verseRef: VerseRef,
): SavedNoteBaseline {
  if (!note) {
    return { content: "", tags: [], verseRef };
  }
  return {
    content: note.content,
    ...(note.body ? { body: note.body } : {}),
    tags: note.tags,
    verseRef: note.verseRef,
  };
}

function matchingEditDraft(
  drafts: PersistableDraft[] | undefined,
  noteId: Id<"notes">,
): PersistableDraft | undefined {
  if (!drafts) return undefined;
  const key = editDraftClientKey(noteId);
  return drafts.find(
    (draft) => draft.noteId === noteId || draft.clientKey === key,
  );
}

function findNewDraftKey(
  editors: Map<string, EditorSlot>,
  verseRef: VerseRef,
): string | null {
  for (const [key, slot] of editors) {
    if (slot.kind === "new" && verseRefsMatch(slot.verseRef, verseRef)) {
      return key;
    }
  }
  return null;
}

function editEditorKey(noteId: Id<"notes">): string {
  return `edit:${noteId}`;
}

function getVerseRefLogDetails(verseRef: VerseRef): {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  isPassage: boolean;
} {
  return {
    book: verseRef.book,
    chapter: verseRef.chapter,
    startVerse: verseRef.startVerse,
    endVerse: verseRef.endVerse,
    isPassage: verseRef.startVerse !== verseRef.endVerse,
  };
}

function createVerseTarget(verseNumber: number): FocusTarget {
  return { kind: "verse", verseNumber };
}

function createPassageTarget(
  anchorVerse: number,
  startVerse: number,
  endVerse: number,
): FocusTarget {
  return { kind: "passage", anchorVerse, startVerse, endVerse };
}

function targetFromVerseRef(ref: VerseRef): FocusTarget {
  if (ref.startVerse === ref.endVerse) {
    return createVerseTarget(ref.startVerse);
  }
  return createPassageTarget(ref.startVerse, ref.startVerse, ref.endVerse);
}

function targetFromSelection(
  startVerse: number,
  endVerse: number,
  verseToPassageAnchor: Map<number, number>,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): FocusTarget {
  if (startVerse === endVerse) {
    const anchorVerse = verseToPassageAnchor.get(startVerse);
    if (anchorVerse === startVerse) {
      const verses = getPassageVersesForAnchor(
        anchorVerse,
        passageNotesByAnchor,
      );
      return createPassageTarget(
        anchorVerse,
        Math.min(...verses),
        Math.max(...verses),
      );
    }
    return createVerseTarget(startVerse);
  }

  return createPassageTarget(startVerse, startVerse, endVerse);
}

function getPassageVersesForAnchor(
  anchorVerse: number,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): number[] {
  const passageNotes = passageNotesByAnchor.get(anchorVerse) ?? [];
  if (passageNotes.length === 0) return [anchorVerse];

  const verses = new Set<number>();
  for (const note of passageNotes) {
    for (
      let verse = note.verseRef.startVerse;
      verse <= note.verseRef.endVerse;
      verse += 1
    ) {
      verses.add(verse);
    }
  }
  return Array.from(verses).sort((a, b) => a - b);
}

function targetMatchesEditorSlot(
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

function getSelectedVersesForTarget(
  target: FocusTarget,
  passageNotesByAnchor: Map<number, NoteWithRef[]>,
): Set<number> {
  if (target.kind === "verse") {
    return new Set([target.verseNumber]);
  }

  const verses = getPassageVersesForAnchor(
    target.anchorVerse,
    passageNotesByAnchor,
  );
  if (verses.length === 1 && verses[0] === target.anchorVerse) {
    for (let verse = target.startVerse; verse <= target.endVerse; verse += 1) {
      verses.push(verse);
    }
    verses.shift();
  }
  return new Set(verses);
}

function areFocusTargetsEqual(
  left: FocusTarget | null,
  right: FocusTarget | null,
): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  if (left.kind !== right.kind) return false;
  if (left.kind === "verse" && right.kind === "verse") {
    return left.verseNumber === right.verseNumber;
  }
  if (left.kind === "passage" && right.kind === "passage") {
    return (
      left.anchorVerse === right.anchorVerse &&
      left.startVerse === right.startVerse &&
      left.endVerse === right.endVerse
    );
  }
  return false;
}

export function usePassageNotesUiState({
  book,
  chapter,
  viewMode,
  setViewMode,
  isFocusMode,
  singleVerseNotes,
  passageNotesByAnchor,
  verseToPassageAnchor,
  onSaveNewNote,
  onSaveEditNote,
  onDeleteNote,
  chapterDrafts,
  chapterDraftsReady,
  chapterNotesReady = true,
  userId,
}: UsePassageNotesUiStateOptions): PassageNotesUiState {
  const [openEditors, setOpenEditors] = useState<Map<string, EditorSlot>>(
    new Map(),
  );
  const [retargetingEditorKey, setRetargetingEditorKey] = useState<
    string | null
  >(null);
  const [inPlaceRetargetActive, setInPlaceRetargetActive] = useState(false);
  const [editorHasChanges, setEditorHasChanges] = useState<Set<string>>(
    new Set(),
  );
  const [viewSelectedVerses, setViewSelectedVerses] = useState<Set<number>>(
    new Set(),
  );
  const [hoveredVerse, setHoveredVerse] = useState<number | null>(null);
  const [hoveredSingleBubble, setHoveredSingleBubble] = useState<number | null>(
    null,
  );
  const [hoveredPassageBubble, setHoveredPassageBubble] = useState<
    number | null
  >(null);
  const [openVerseKeys, setOpenVerseKeys] = useState<Set<number>>(new Set());
  const [openPassageKeys, setOpenPassageKeys] = useState<Set<number>>(
    new Set(),
  );
  const [isPassageSelection, setIsPassageSelection] = useState(false);
  const [currentFocusTarget, setCurrentFocusTarget] =
    useState<FocusTarget | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressNextDocumentClickRef = useRef(false);
  const editorHasChangesRef = useRef<Set<string>>(new Set());
  const activeEditorKeyRef = useRef<string | null>(null);
  const lastActiveTargetRef = useRef<FocusTarget | null>(null);
  /** Anchors the user collapsed in read mode; skip auto-reopen until chapter change. */
  const readPassageAutoOpenSuppressedRef = useRef<Set<number>>(new Set());
  const hydratedChapterRef = useRef<string | null>(null);
  const hydratedDraftKeysRef = useRef<Set<string>>(new Set());
  const hydrateSettledRef = useRef(false);
  const notesBaselineReadyRef = useRef(false);
  const seenNoteIdsForRemoteDoneRef = useRef<Set<string>>(new Set());
  const remoteDoneSpansRef = useRef<Set<string>>(new Set());
  const remoteDoneChapterRef = useRef<string | null>(null);
  const seenNoteIdsRef = useRef<Set<string>>(new Set());
  const seenNotesChapterRef = useRef<string | null>(null);
  const chapterDraftsRef = useRef(chapterDrafts);
  useLayoutEffect(() => {
    chapterDraftsRef.current = chapterDrafts;
  }, [chapterDrafts]);
  const openEditorsRef = useRef(openEditors);
  useLayoutEffect(() => {
    openEditorsRef.current = openEditors;
  }, [openEditors]);
  const retargetingEditorKeyRef = useRef(retargetingEditorKey);
  useLayoutEffect(() => {
    retargetingEditorKeyRef.current = retargetingEditorKey;
  }, [retargetingEditorKey]);

  const draftsQueryReady = chapterDraftsReady ?? chapterDrafts !== undefined;

  useLayoutEffect(() => {
    if (viewMode !== "compose") {
      hydratedChapterRef.current = null;
      hydratedDraftKeysRef.current = new Set();
      hydrateSettledRef.current = false;
      return;
    }
    if (chapterDrafts === undefined) return;
    const chapterKey = `${book}:${chapter}`;
    const chapterChanged = hydratedChapterRef.current !== chapterKey;
    if (chapterChanged) {
      hydratedChapterRef.current = chapterKey;
      hydratedDraftKeysRef.current = new Set();
      hydrateSettledRef.current = false;
    }

    if (hydrateSettledRef.current) return;

    const draftsForChapter = chapterDrafts.filter(
      (draft) =>
        draft.verseRef.book === book && draft.verseRef.chapter === chapter,
    );
    const sourceEditors = chapterChanged
      ? new Map<string, EditorSlot>()
      : openEditorsRef.current;
    const openClientKeys = new Set<string>(hydratedDraftKeysRef.current);
    const openSpans = new Set<string>();
    for (const slot of sourceEditors.values()) {
      if (slot.kind !== "new") continue;
      openClientKeys.add(
        slot.draftClientKey ?? newDraftClientKey(book, chapter, slot.editorKey),
      );
      openSpans.add(spanKeyForRef(slot.verseRef));
    }
    const toOpen = newDraftsToOpen({
      drafts: draftsForChapter,
      openClientKeys,
      openSpans,
    });
    for (const draft of draftsForChapter) {
      if (!draft.noteId) hydratedDraftKeysRef.current.add(draft.clientKey);
    }
    if (draftsQueryReady) hydrateSettledRef.current = true;
    if (!chapterChanged && toOpen.length === 0) return;

    // Draft list is an external Convex/localStorage snapshot.
    setOpenEditors((prev) => {
      const next = new Map<string, EditorSlot>();
      if (!chapterChanged) {
        for (const [key, slot] of prev) next.set(key, slot);
      }
      for (const draft of toOpen) {
        const parsed = parseNewDraftClientKey(draft.clientKey);
        if (!parsed) continue;
        const key =
          allocateNewEditorKey(draft.verseRef, next) ?? parsed.editorKey;
        if (next.has(key)) continue;
        next.set(key, {
          kind: "new",
          editorKey: key,
          verseRef: draft.verseRef,
          snapshot: snapshotFromDraft(draft),
          draftClientKey: draft.clientKey,
          autoFocus: false,
        });
      }
      return next;
    });
  }, [book, chapter, chapterDrafts, draftsQueryReady, viewMode]);

  useEffect(() => {
    const chapterKey = `${book}:${chapter}`;
    if (seenNotesChapterRef.current !== chapterKey) {
      seenNotesChapterRef.current = chapterKey;
      seenNoteIdsRef.current = new Set();
    }
    const live = new Set<string>();
    for (const notes of singleVerseNotes.values()) {
      for (const note of notes) live.add(String(note.noteId));
    }
    for (const notes of passageNotesByAnchor.values()) {
      for (const note of notes) live.add(String(note.noteId));
    }
    const gone: string[] = [];
    for (const id of seenNoteIdsRef.current) {
      if (!live.has(id)) gone.push(id);
    }
    seenNoteIdsRef.current = live;
    if (gone.length === 0) return;
    const toDrop: string[] = [];
    for (const [key, slot] of openEditorsRef.current) {
      if (slot.kind !== "edit") continue;
      if (!gone.includes(String(slot.noteId))) continue;
      markDraftForDiscard(editDraftClientKey(slot.noteId), userId);
      toDrop.push(key);
    }
    if (toDrop.length === 0) return;
    // Saved note vanished (deleted in another tab); drop the empty editor.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close editors whose notes no longer exist
    setOpenEditors((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const key of toDrop) {
        if (!next.has(key)) continue;
        next.delete(key);
        changed = true;
      }
      return changed ? next : prev;
    });
    setEditorHasChanges((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const key of toDrop) {
        if (!next.has(key)) continue;
        next.delete(key);
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [book, chapter, passageNotesByAnchor, singleVerseNotes, userId]);

  useEffect(() => {
    const chapterKey = `${book}:${chapter}`;
    if (remoteDoneChapterRef.current !== chapterKey) {
      remoteDoneChapterRef.current = chapterKey;
      notesBaselineReadyRef.current = false;
      seenNoteIdsForRemoteDoneRef.current = new Set();
      remoteDoneSpansRef.current = new Set();
    }
    const liveNotes = collectChapterNotes(
      singleVerseNotes,
      passageNotesByAnchor,
    );
    const liveIds = new Set(liveNotes.map((note) => String(note.noteId)));
    if (!chapterNotesReady) return;
    if (!notesBaselineReadyRef.current) {
      notesBaselineReadyRef.current = true;
      seenNoteIdsForRemoteDoneRef.current = liveIds;
      return;
    }
    for (const note of liveNotes) {
      if (seenNoteIdsForRemoteDoneRef.current.has(String(note.noteId))) {
        continue;
      }
      remoteDoneSpansRef.current.add(spanKeyForRef(note.verseRef));
    }
    seenNoteIdsForRemoteDoneRef.current = liveIds;

    const draftKeys = new Set(
      (chapterDrafts ?? []).map((draft) => draft.clientKey),
    );
    const toClose: Array<{
      key: string;
      verseRef: VerseRef;
      clientKey: string;
    }> = [];
    for (const [key, slot] of openEditorsRef.current) {
      if (slot.kind !== "new" || slot.autoFocus !== false) continue;
      const clientKey =
        slot.draftClientKey ?? newDraftClientKey(book, chapter, slot.editorKey);
      const local = userId ? readLocalDraft(userId, clientKey) : null;
      if (
        !shouldCloseForRemoteDone({
          draftStillPresent: draftKeys.has(clientKey),
          locallyEdited: draftHasLocalEdits(local, {
            body: slot.snapshot?.body,
            tags: slot.snapshot?.tags,
            verseRef: slot.verseRef,
          }),
          noteAppearedOnSpan: remoteDoneSpansRef.current.has(
            spanKeyForRef(slot.verseRef),
          ),
        })
      ) {
        continue;
      }
      toClose.push({ key, verseRef: slot.verseRef, clientKey });
    }
    if (toClose.length === 0) return;

    for (const item of toClose) {
      markDraftForDiscard(item.clientKey, userId);
    }
    // Remote Done on another device; close the stale auto-opened editor.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- close editors whose drafts became saved notes
    setOpenEditors((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const item of toClose) {
        if (!next.has(item.key)) continue;
        next.delete(item.key);
        changed = true;
      }
      return changed ? next : prev;
    });
    setEditorHasChanges((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const item of toClose) {
        if (!next.has(item.key)) continue;
        next.delete(item.key);
        changed = true;
      }
      return changed ? next : prev;
    });
    setOpenVerseKeys((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const item of toClose) {
        if (item.verseRef.startVerse !== item.verseRef.endVerse) continue;
        if (next.has(item.verseRef.startVerse)) continue;
        next.add(item.verseRef.startVerse);
        changed = true;
      }
      return changed ? next : prev;
    });
    setOpenPassageKeys((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const item of toClose) {
        if (item.verseRef.startVerse === item.verseRef.endVerse) continue;
        if (next.has(item.verseRef.startVerse)) continue;
        next.add(item.verseRef.startVerse);
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [
    book,
    chapter,
    chapterDrafts,
    chapterNotesReady,
    passageNotesByAnchor,
    singleVerseNotes,
    userId,
  ]);

  // --- Derived values from the unified openEditors map ---

  const editingNoteIds = useMemo(() => {
    const s = new Set<Id<"notes">>();
    for (const slot of openEditors.values()) {
      if (slot.kind === "edit") s.add(slot.noteId);
    }
    return s;
  }, [openEditors]);

  const newDraftsByAnchor = useMemo(() => {
    const m = new Map<number, NewDraftAtAnchor[]>();
    for (const slot of openEditors.values()) {
      if (slot.kind !== "new") continue;
      const anchor = slot.verseRef.startVerse;
      const entry: NewDraftAtAnchor = {
        editorKey: slot.editorKey,
        verseRef: slot.verseRef,
        snapshot: slot.snapshot,
        draftClientKey: slot.draftClientKey,
        autoFocus: slot.autoFocus,
      };
      const arr = m.get(anchor);
      if (arr) {
        arr.push(entry);
      } else {
        m.set(anchor, [entry]);
      }
    }
    return m;
  }, [openEditors]);

  const editComposersByAnchor = useMemo(() => {
    const m = new Map<number, EditComposerAtAnchor[]>();
    for (const slot of openEditors.values()) {
      if (slot.kind !== "edit") continue;
      const anchor = slot.verseRef.startVerse;
      const entry: EditComposerAtAnchor = {
        noteId: slot.noteId,
        editorKey: editorKey(slot),
        verseRef: slot.verseRef,
        originalVerseRef: slot.originalVerseRef,
        snapshot: slot.snapshot,
        savedBaseline: slot.savedBaseline,
      };
      const arr = m.get(anchor);
      if (arr) {
        arr.push(entry);
      } else {
        m.set(anchor, [entry]);
      }
    }
    return m;
  }, [openEditors]);

  const savedEditOverrides = useMemo(() => {
    const m = new Map<Id<"notes">, SavedEditOverride>();
    for (const slot of openEditors.values()) {
      if (slot.kind !== "edit") continue;
      m.set(slot.noteId, {
        verseRef: slot.verseRef,
        snapshot: slot.snapshot,
        rangeDirty: !verseRefsMatch(slot.verseRef, slot.originalVerseRef),
        savedBaseline: slot.savedBaseline,
      });
    }
    return m;
  }, [openEditors]);

  const draftCoveredVerses = useMemo(() => {
    const s = new Set<number>();
    for (const slot of openEditors.values()) {
      for (let v = slot.verseRef.startVerse; v <= slot.verseRef.endVerse; v++) {
        s.add(v);
      }
    }
    return s;
  }, [openEditors]);

  const passageDraftVerses = useMemo(() => {
    const s = new Set<number>();
    for (const slot of openEditors.values()) {
      if (slot.verseRef.startVerse === slot.verseRef.endVerse) continue;
      for (let v = slot.verseRef.startVerse; v <= slot.verseRef.endVerse; v++) {
        s.add(v);
      }
    }
    return s;
  }, [openEditors]);

  const hasDirtyEditors = editorHasChanges.size > 0;

  const expandedPassageRanges = useMemo(() => {
    const ranges: ExpandedPassageRange[] = [];

    for (const anchor of openPassageKeys) {
      const notes = passageNotesByAnchor.get(anchor);
      if (!notes || notes.length === 0) continue;
      const visibleNotes = notes.filter(
        (note) => !editingNoteIds.has(note.noteId),
      );
      if (visibleNotes.length === 0) continue;
      let minVerse = Infinity;
      let maxVerse = -Infinity;
      for (const note of visibleNotes) {
        minVerse = Math.min(minVerse, note.verseRef.startVerse);
        maxVerse = Math.max(maxVerse, note.verseRef.endVerse);
      }
      ranges.push({
        anchorVerse: anchor,
        startVerse: minVerse,
        endVerse: maxVerse,
      });
    }

    for (const slot of openEditors.values()) {
      if (slot.verseRef.startVerse === slot.verseRef.endVerse) continue;
      const anchor = slot.verseRef.startVerse;
      if (!ranges.some((r) => r.anchorVerse === anchor)) {
        ranges.push({
          anchorVerse: anchor,
          startVerse: slot.verseRef.startVerse,
          endVerse: slot.verseRef.endVerse,
        });
      }
    }

    return ranges;
  }, [openPassageKeys, passageNotesByAnchor, openEditors, editingNoteIds]);

  useEffect(() => {
    editorHasChangesRef.current = editorHasChanges;
  }, [editorHasChanges]);

  const markTargetActive = useCallback((target: FocusTarget) => {
    lastActiveTargetRef.current = target;
    setCurrentFocusTarget((prev) =>
      areFocusTargetsEqual(prev, target) ? prev : target,
    );
  }, []);

  const clearActiveEditorFocus = useCallback(() => {
    activeEditorKeyRef.current = null;
  }, []);

  const selectedVerses = useMemo(() => {
    if (draftCoveredVerses.size === 0) return viewSelectedVerses;
    if (viewSelectedVerses.size === 0) return draftCoveredVerses;
    const s = new Set(viewSelectedVerses);
    for (const v of draftCoveredVerses) s.add(v);
    return s;
  }, [draftCoveredVerses, viewSelectedVerses]);

  // Open passage groups in read mode when the passage span has no per-verse
  // notes. Re-run when note data loads.
  useEffect(() => {
    if (viewMode !== "read") return;
    setOpenPassageKeys((prev) => {
      let next: Set<number> | null = null;
      const suppressed = readPassageAutoOpenSuppressedRef.current;
      for (const [anchor, notes] of passageNotesByAnchor) {
        if (notes.length === 0) continue;
        if (suppressed.has(anchor)) continue;
        let minVerse = Infinity;
        let maxVerse = -Infinity;
        for (const note of notes) {
          minVerse = Math.min(minVerse, note.verseRef.startVerse);
          maxVerse = Math.max(maxVerse, note.verseRef.endVerse);
        }
        let hasVerseNoteInRange = false;
        for (let v = minVerse; v <= maxVerse; v++) {
          if ((singleVerseNotes.get(v)?.length ?? 0) > 0) {
            hasVerseNoteInRange = true;
            break;
          }
        }
        if (!hasVerseNoteInRange && !prev.has(anchor)) {
          next ??= new Set(prev);
          next.add(anchor);
        }
      }
      return next ?? prev;
    });
  }, [viewMode, passageNotesByAnchor, singleVerseNotes]);

  // --- Outside click ---

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (suppressNextDocumentClickRef.current) {
        suppressNextDocumentClickRef.current = false;
        return;
      }

      const textSelection = window.getSelection();
      if (textSelection && !textSelection.isCollapsed) {
        return;
      }

      if (isInsideInteractiveSurface(event)) return;
      if (isInsideDismissExemptChrome(event)) return;

      setOpenVerseKeys(new Set());
      if (viewMode !== "read") {
        setOpenPassageKeys(new Set());
      }
      setViewSelectedVerses(new Set());
      setIsPassageSelection(false);

      const dirtyKeys = editorHasChangesRef.current;
      if (dirtyKeys.size === 0) {
        setOpenEditors(new Map());
        setEditorHasChanges(new Set());
        setRetargetingEditorKey(null);
        setInPlaceRetargetActive(false);
      } else {
        const keepRetarget =
          retargetingEditorKeyRef.current !== null &&
          dirtyKeys.has(retargetingEditorKeyRef.current);
        if (!keepRetarget) {
          setRetargetingEditorKey(null);
          setInPlaceRetargetActive(false);
        }
        setOpenEditors((prev) => {
          const next = new Map<string, EditorSlot>();
          for (const [key, slot] of prev) {
            if (dirtyKeys.has(key)) next.set(key, slot);
          }
          return next;
        });
      }
    }

    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [viewMode]);

  // --- Helpers ---

  const getSelectedVersesForPassageAnchor = useCallback(
    (anchorVerse: number) => {
      return getSelectedVersesForTarget(
        createPassageTarget(anchorVerse, anchorVerse, anchorVerse),
        passageNotesByAnchor,
      );
    },
    [passageNotesByAnchor],
  );

  const closePassageNotes = useCallback(
    (verseNumber: number) => {
      if (viewMode === "read") {
        readPassageAutoOpenSuppressedRef.current.add(verseNumber);
      }
      setOpenPassageKeys((prev) => {
        const next = new Set(prev);
        next.delete(verseNumber);
        return next;
      });
      const passageVerses = getSelectedVersesForPassageAnchor(verseNumber);
      setViewSelectedVerses((prev) => {
        const next = new Set(prev);
        for (const v of passageVerses) next.delete(v);
        return next;
      });
    },
    [getSelectedVersesForPassageAnchor, viewMode],
  );

  const closePassagesIntersectingRange = useCallback(
    (startVerse: number, endVerse: number, excludeNoteId?: Id<"notes">) => {
      const anchors = openPassageAnchorsIntersectingRange(
        openPassageKeys,
        startVerse,
        endVerse,
        passageNotesByAnchor,
      );
      for (const anchor of anchors) {
        if (excludeNoteId) {
          const notes = passageNotesByAnchor.get(anchor) ?? [];
          if (notes.some((note) => note.noteId === excludeNoteId)) continue;
        }
        closePassageNotes(anchor);
      }
    },
    [closePassageNotes, openPassageKeys, passageNotesByAnchor],
  );

  const addNewDraft = useCallback(
    (ref: VerseRef) => {
      if (allocateNewEditorKey(ref, openEditorsRef.current) === null) return;
      const persisted = matchingNewDraft(chapterDraftsRef.current, ref);
      const verseRef = persisted?.verseRef ?? ref;
      markTargetActive(targetFromVerseRef(verseRef));
      logInteraction("notes", "editor-opened", {
        mode: "create",
        ...getVerseRefLogDetails(verseRef),
      });
      setOpenEditors((prev) => {
        const key = allocateNewEditorKey(ref, prev);
        if (!key) return prev;
        const next = new Map(prev);
        next.set(key, {
          kind: "new",
          editorKey: key,
          verseRef,
          snapshot: persisted ? snapshotFromDraft(persisted) : undefined,
          draftClientKey:
            persisted?.clientKey ??
            newDraftClientKey(verseRef.book, verseRef.chapter, key),
        });
        return next;
      });
    },
    [markTargetActive],
  );

  const retargetOpenEditor = useCallback(
    (key: string, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      const slot = openEditorsRef.current.get(key);
      if (!slot) return;
      if (verseRefsMatch(slot.verseRef, nextRef)) return;

      markTargetActive(targetFromVerseRef(nextRef));
      setIsPassageSelection(nextRef.startVerse !== nextRef.endVerse);
      setViewSelectedVerses((prev) => {
        const next = new Set(prev);
        for (
          let verse = slot.verseRef.startVerse;
          verse <= slot.verseRef.endVerse;
          verse += 1
        ) {
          next.delete(verse);
        }
        for (
          let verse = nextRef.startVerse;
          verse <= nextRef.endVerse;
          verse += 1
        ) {
          next.add(verse);
        }
        return next;
      });
      setRetargetingEditorKey(key);
      setInPlaceRetargetActive(
        isInPlaceGroupRetarget(
          {
            startVerse: slot.verseRef.startVerse,
            endVerse: slot.verseRef.endVerse,
          },
          {
            startVerse: nextRef.startVerse,
            endVerse: nextRef.endVerse,
          },
        ),
      );
      setOpenEditors((prev) => {
        const current = prev.get(key);
        if (!current) return prev;
        if (verseRefsMatch(current.verseRef, nextRef)) return prev;
        const next = new Map(prev);
        if (current.kind === "new") {
          next.set(key, {
            kind: "new",
            editorKey: current.editorKey,
            verseRef: nextRef,
            snapshot,
            draftClientKey: current.draftClientKey,
          });
        } else {
          next.set(key, {
            kind: "edit",
            noteId: current.noteId,
            verseRef: nextRef,
            originalVerseRef: current.originalVerseRef,
            snapshot,
            savedBaseline: current.savedBaseline,
          });
        }
        return next;
      });
      if (slot.kind === "edit") {
        const oldStart = slot.verseRef.startVerse;
        const nextIsRange = nextRef.startVerse !== nextRef.endVerse;
        setOpenVerseKeys((prev) => {
          const next = new Set(prev);
          next.delete(oldStart);
          if (!nextIsRange) next.add(nextRef.startVerse);
          return next;
        });
        setOpenPassageKeys((prev) => {
          const next = new Set(prev);
          next.delete(oldStart);
          if (nextIsRange) next.add(nextRef.startVerse);
          return next;
        });
      }
      if (nextRef.startVerse !== nextRef.endVerse) {
        closePassagesIntersectingRange(
          nextRef.startVerse,
          nextRef.endVerse,
          slot.kind === "edit" ? slot.noteId : undefined,
        );
      }
    },
    [closePassagesIntersectingRange, markTargetActive],
  );

  const retargetNewDraft = useCallback(
    (key: string, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      const slot = openEditorsRef.current.get(key);
      if (!slot || slot.kind !== "new") return;
      retargetOpenEditor(key, nextRef, snapshot);
    },
    [retargetOpenEditor],
  );

  const retargetEditNote = useCallback(
    (noteId: Id<"notes">, nextRef: VerseRef, snapshot: NewDraftSnapshot) => {
      retargetOpenEditor(editEditorKey(noteId), nextRef, snapshot);
    },
    [retargetOpenEditor],
  );

  const removeEditor = useCallback((key: string) => {
    if (activeEditorKeyRef.current === key) {
      activeEditorKeyRef.current = null;
    }
    if (retargetingEditorKeyRef.current === key) {
      setRetargetingEditorKey(null);
      setInPlaceRetargetActive(false);
    }
    setOpenEditors((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
    setEditorHasChanges((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  /**
   * In read mode, allow only one editor at a time. Closing the current
   * editor keeps its draft.
   */
  const gateReadModeEditor = useCallback(
    (action: () => void): boolean => {
      if (viewMode !== "read") {
        action();
        return true;
      }
      const currentEditors = openEditorsRef.current;
      if (currentEditors.size === 0) {
        action();
        return true;
      }
      setOpenEditors(new Map());
      setEditorHasChanges(new Set());
      setRetargetingEditorKey(null);
      setInPlaceRetargetActive(false);
      action();
      return true;
    },
    [viewMode],
  );

  // --- Selection complete ---

  const handleSelectionComplete = useCallback(
    (selection: { startVerse: number; endVerse: number }) => {
      const executeSelection = () => {
        clearActiveEditorFocus();
        markTargetActive(
          targetFromSelection(
            selection.startVerse,
            selection.endVerse,
            verseToPassageAnchor,
            passageNotesByAnchor,
          ),
        );

        if (selection.startVerse === selection.endVerse) {
          const verseNumber = selection.startVerse;
          const singleNotes = singleVerseNotes.get(verseNumber) ?? [];

          setIsPassageSelection(false);

          if (singleNotes.length > 0) {
            if (isFocusMode) {
              setOpenVerseKeys(new Set([verseNumber]));
              setOpenPassageKeys(new Set());
              setViewSelectedVerses(new Set([verseNumber]));
            } else {
              setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
              setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
            }
          } else {
            if (isFocusMode) {
              setOpenVerseKeys(new Set());
              setOpenPassageKeys(new Set());
            }
            addNewDraft({
              book,
              chapter,
              startVerse: verseNumber,
              endVerse: verseNumber,
            });
            setViewSelectedVerses(
              isFocusMode
                ? new Set([verseNumber])
                : (prev) => new Set(prev).add(verseNumber),
            );
          }
          return;
        }

        if (isFocusMode) {
          setOpenVerseKeys(new Set());
          setOpenPassageKeys(new Set());
        }
        addNewDraft({
          book,
          chapter,
          startVerse: selection.startVerse,
          endVerse: selection.endVerse,
        });
        setIsPassageSelection(true);
        closePassagesIntersectingRange(
          selection.startVerse,
          selection.endVerse,
        );
      };

      gateReadModeEditor(executeSelection);
    },
    [
      addNewDraft,
      book,
      chapter,
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      gateReadModeEditor,
      isFocusMode,
      markTargetActive,
      passageNotesByAnchor,
      singleVerseNotes,
      verseToPassageAnchor,
    ],
  );

  // --- Mouse/selection ---

  const {
    selectionStart,
    selectionEnd,
    isDragging,
    isInSelection,
    handleMouseDown,
    handleMouseEnter: handleSelectionMouseEnter,
    handleMouseUp: selectionHandleMouseUp,
    clearSelection,
  } = useVerseSelection(handleSelectionComplete);

  const handleVerseMouseDown = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      markTargetActive(createVerseTarget(verseNumber));
      if (selectedVerses.has(verseNumber)) return;
      handleMouseDown(verseNumber);
    },
    [clearActiveEditorFocus, handleMouseDown, markTargetActive, selectedVerses],
  );

  const handleMouseEnter = useCallback(
    (verseNumber: number) => {
      setHoveredVerse(verseNumber);
      handleSelectionMouseEnter(verseNumber);
    },
    [handleSelectionMouseEnter],
  );

  const handleMouseLeave = useCallback(() => {
    setHoveredVerse(null);
  }, []);

  const handleMouseUp = useCallback(() => {
    const didCompleteSelection = selectionHandleMouseUp();
    if (didCompleteSelection) {
      suppressNextDocumentClickRef.current = true;
    }
    setHoveredVerse(null);
  }, [selectionHandleMouseUp]);

  const fullResetForModeSwitch = useCallback(() => {
    activeEditorKeyRef.current = null;
    lastActiveTargetRef.current = null;
    setCurrentFocusTarget(null);
    setOpenVerseKeys(new Set());
    setOpenPassageKeys(new Set());
    setOpenEditors(new Map());
    setEditorHasChanges(new Set());
    setRetargetingEditorKey(null);
    setInPlaceRetargetActive(false);
    setViewSelectedVerses(new Set());
    setIsPassageSelection(false);
    clearSelection();
  }, [clearSelection]);

  const handleSingleBubbleMouseEnter = useCallback((verseNumber: number) => {
    setHoveredSingleBubble(verseNumber);
  }, []);

  const handleSingleBubbleMouseLeave = useCallback(() => {
    setHoveredSingleBubble(null);
  }, []);

  const handlePassageBubbleMouseEnter = useCallback((verseNumber: number) => {
    setHoveredPassageBubble(verseNumber);
  }, []);

  const handlePassageBubbleMouseLeave = useCallback(() => {
    setHoveredPassageBubble(null);
  }, []);

  // --- Note actions ---

  const handleAddNote = useCallback(
    (verseNumber: number) => {
      gateReadModeEditor(() => {
        clearActiveEditorFocus();
        markTargetActive(createVerseTarget(verseNumber));
        if (isFocusMode) {
          setOpenPassageKeys(new Set());
        }
        addNewDraft({
          book,
          chapter,
          startVerse: verseNumber,
          endVerse: verseNumber,
        });
        const existingNotes = singleVerseNotes.get(verseNumber) ?? [];
        if (existingNotes.length > 0) {
          if (isFocusMode) {
            setOpenVerseKeys(new Set([verseNumber]));
          } else {
            setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
          }
        } else if (isFocusMode) {
          setOpenVerseKeys(new Set());
        }
        setViewSelectedVerses(
          isFocusMode
            ? new Set([verseNumber])
            : (prev) => new Set(prev).add(verseNumber),
        );
        setIsPassageSelection(false);
      });
    },
    [
      addNewDraft,
      book,
      chapter,
      clearActiveEditorFocus,
      gateReadModeEditor,
      isFocusMode,
      markTargetActive,
      singleVerseNotes,
    ],
  );

  const notifyEditorDirty = useCallback((key: string, isDirty: boolean) => {
    setEditorHasChanges((prev) => {
      const alreadyTracked = prev.has(key);
      if (isDirty === alreadyTracked) return prev;
      const next = new Set(prev);
      if (isDirty) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
  }, []);

  const focusModeAdvanceToVerse = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      markTargetActive(createVerseTarget(verseNumber));
      addNewDraft({
        book,
        chapter,
        startVerse: verseNumber,
        endVerse: verseNumber,
      });

      const existingNotes = singleVerseNotes.get(verseNumber) ?? [];
      setOpenVerseKeys(
        existingNotes.length > 0 ? new Set([verseNumber]) : new Set(),
      );
      setOpenPassageKeys(new Set());
      setViewSelectedVerses(new Set([verseNumber]));
      setIsPassageSelection(false);
    },
    [
      addNewDraft,
      book,
      chapter,
      clearActiveEditorFocus,
      markTargetActive,
      singleVerseNotes,
    ],
  );

  const handleSaveNew = useCallback(
    async (verseRef: VerseRef, body: NoteBody, tags: string[]) => {
      await onSaveNewNote(verseRef, body, tags);
      const slotKey = findNewDraftKey(openEditorsRef.current, verseRef);
      if (slotKey) removeEditor(slotKey);
      if (verseRef.startVerse !== verseRef.endVerse) {
        if (isFocusMode) {
          setOpenPassageKeys(new Set([verseRef.startVerse]));
          setOpenVerseKeys(new Set());
        } else {
          setOpenPassageKeys((prev) => new Set(prev).add(verseRef.startVerse));
        }
      } else {
        if (isFocusMode) {
          const nextVerse = verseRef.startVerse + 1;
          const chapterVerseCount = getChapterVerseCount(book, chapter);
          if (chapterVerseCount !== null && nextVerse <= chapterVerseCount) {
            focusModeAdvanceToVerse(nextVerse);
            return;
          }
          setOpenVerseKeys(new Set([verseRef.startVerse]));
          setOpenPassageKeys(new Set());
          setViewSelectedVerses(new Set([verseRef.startVerse]));
          setIsPassageSelection(false);
        } else {
          setOpenVerseKeys((prev) => new Set(prev).add(verseRef.startVerse));
        }
      }
    },
    [
      book,
      chapter,
      focusModeAdvanceToVerse,
      isFocusMode,
      onSaveNewNote,
      removeEditor,
    ],
  );

  const handleSaveEdit = useCallback(
    async (noteId: Id<"notes">, body: NoteBody, tags: string[]) => {
      const slot = openEditorsRef.current.get(editEditorKey(noteId));
      const verseRef =
        slot?.kind === "edit" &&
        !verseRefsMatch(slot.verseRef, slot.originalVerseRef)
          ? slot.verseRef
          : undefined;
      await onSaveEditNote(noteId, body, tags, verseRef);
      removeEditor(editEditorKey(noteId));
    },
    [onSaveEditNote, removeEditor],
  );

  const handleDelete = useCallback(
    async (noteId: Id<"notes">) => {
      await onDeleteNote(noteId);
    },
    [onDeleteNote],
  );

  const clearCancelledDraftSelection = useCallback(
    (verseRef: VerseRef) => {
      setViewSelectedVerses((prev) => {
        if (prev.size === 0) return prev;

        const next = new Set(prev);
        for (
          let verse = verseRef.startVerse;
          verse <= verseRef.endVerse;
          verse += 1
        ) {
          next.delete(verse);
        }

        if (
          verseRef.startVerse === verseRef.endVerse &&
          openVerseKeys.has(verseRef.startVerse) &&
          (singleVerseNotes.get(verseRef.startVerse)?.length ?? 0) > 0
        ) {
          next.add(verseRef.startVerse);
        }

        for (const anchor of openPassageKeys) {
          const passageVerses = getSelectedVersesForPassageAnchor(anchor);
          const hadExplicitSelection = Array.from(passageVerses).some((verse) =>
            prev.has(verse),
          );
          if (!hadExplicitSelection) continue;
          for (const verse of passageVerses) {
            next.add(verse);
          }
        }

        return next;
      });
    },
    [
      getSelectedVersesForPassageAnchor,
      openPassageKeys,
      openVerseKeys,
      singleVerseNotes,
    ],
  );

  const handleClickAway = useCallback(() => {
    activeEditorKeyRef.current = null;
    lastActiveTargetRef.current = null;
    setCurrentFocusTarget(null);
    setOpenVerseKeys(new Set());
    if (viewMode !== "read") {
      setOpenPassageKeys(new Set());
    }
    setOpenEditors(new Map());
    setEditorHasChanges(new Set());
    setRetargetingEditorKey(null);
    setInPlaceRetargetActive(false);
    setViewSelectedVerses(new Set());
    setIsPassageSelection(false);
    clearSelection();
  }, [clearSelection, viewMode]);

  const setViewModeWithNotesReset = useCallback(
    (next: PassageViewMode) => {
      if (next === viewMode) return;
      fullResetForModeSwitch();
      setViewMode(next);
    },
    [fullResetForModeSwitch, setViewMode, viewMode],
  );

  const cancelEditor = useCallback(
    (key: string) => {
      const slot = openEditorsRef.current.get(key);
      if (slot) {
        logInteraction("notes", "editor-cancelled", {
          mode: slot.kind === "new" ? "create" : "edit",
          noteId: slot.kind === "edit" ? slot.noteId : undefined,
          ...getVerseRefLogDetails(slot.verseRef),
        });
      }
      removeEditor(key);
      if (slot?.kind === "new") {
        clearCancelledDraftSelection(slot.verseRef);
      }
    },
    [clearCancelledDraftSelection, removeEditor],
  );

  // --- Escape key ---

  const requestClearSelection = useCallback(() => {
    handleClickAway();
  }, [handleClickAway]);

  useEffect(() => {
    function handleEscapeKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (
        openVerseKeys.size === 0 &&
        openPassageKeys.size === 0 &&
        openEditors.size === 0 &&
        viewSelectedVerses.size === 0
      ) {
        return;
      }
      handleClickAway();
    }

    document.addEventListener("keydown", handleEscapeKey);
    return () => document.removeEventListener("keydown", handleEscapeKey);
  }, [
    handleClickAway,
    openPassageKeys,
    openVerseKeys,
    openEditors,
    viewSelectedVerses,
  ]);

  // --- Open / edit note groups ---

  const openVerseNotes = useCallback(
    (verseNumber: number) => {
      clearActiveEditorFocus();
      markTargetActive(createVerseTarget(verseNumber));
      if (isFocusMode) {
        setOpenVerseKeys(new Set([verseNumber]));
        setOpenPassageKeys(new Set());
        setViewSelectedVerses(new Set([verseNumber]));
      } else {
        setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
        setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
      }
      setIsPassageSelection(false);
    },
    [clearActiveEditorFocus, isFocusMode, markTargetActive],
  );

  const closeVerseNotes = useCallback((verseNumber: number) => {
    setOpenVerseKeys((prev) => {
      const next = new Set(prev);
      next.delete(verseNumber);
      return next;
    });
    setViewSelectedVerses((prev) => {
      const next = new Set(prev);
      next.delete(verseNumber);
      return next;
    });
  }, []);

  const openPassageNotes = useCallback(
    (verseNumber: number) => {
      readPassageAutoOpenSuppressedRef.current.delete(verseNumber);
      const passageVerses = getSelectedVersesForPassageAnchor(verseNumber);
      clearActiveEditorFocus();
      const sortedPassageVerses = Array.from(passageVerses).sort(
        (a, b) => a - b,
      );
      markTargetActive(
        createPassageTarget(
          verseNumber,
          sortedPassageVerses[0] ?? verseNumber,
          sortedPassageVerses[sortedPassageVerses.length - 1] ?? verseNumber,
        ),
      );
      if (isFocusMode) {
        setOpenPassageKeys(new Set([verseNumber]));
        setOpenVerseKeys(new Set());
        setViewSelectedVerses(new Set(passageVerses));
      } else {
        setOpenPassageKeys((prev) => new Set(prev).add(verseNumber));
        setOpenVerseKeys((prev) => {
          const next = new Set(prev);
          for (const v of passageVerses) {
            next.delete(v);
          }
          return next;
        });
        setViewSelectedVerses((prev) => {
          const next = new Set(prev);
          for (const v of passageVerses) next.add(v);
          return next;
        });
      }
      setIsPassageSelection(true);
    },
    [
      clearActiveEditorFocus,
      getSelectedVersesForPassageAnchor,
      isFocusMode,
      markTargetActive,
    ],
  );

  const handleNoteDeleteCleanup = useCallback(
    (noteId: Id<"notes">, verseNumber: number, isPassage: boolean) => {
      removeEditor(editEditorKey(noteId));
      clearSelection();
      setHoveredVerse(null);
      setHoveredSingleBubble(null);
      setHoveredPassageBubble(null);
      setIsPassageSelection(false);
      if (isPassage) {
        closePassageNotes(verseNumber);
      } else {
        closeVerseNotes(verseNumber);
      }
    },
    [clearSelection, closePassageNotes, closeVerseNotes, removeEditor],
  );

  const startEditingNote = useCallback(
    (
      noteId: Id<"notes">,
      verseRef: VerseRef,
      verseNumber: number,
      isPassage: boolean,
    ) => {
      gateReadModeEditor(() => {
        const key = editEditorKey(noteId);
        if (openEditorsRef.current.has(key)) return;
        clearActiveEditorFocus();
        markTargetActive(
          isPassage
            ? createPassageTarget(
                verseNumber,
                verseRef.startVerse,
                verseRef.endVerse,
              )
            : createVerseTarget(verseNumber),
        );
        logInteraction("notes", "editor-opened", {
          mode: "edit",
          noteId,
          ...getVerseRefLogDetails(verseRef),
          isPassage,
        });
        const persisted = matchingEditDraft(chapterDraftsRef.current, noteId);
        const savedBaseline = baselineFromNote(
          findSavedNote(noteId, singleVerseNotes, passageNotesByAnchor),
          verseRef,
        );
        setOpenEditors((prev) => {
          if (prev.has(key)) return prev;
          const next = new Map(prev);
          next.set(key, {
            kind: "edit",
            noteId,
            verseRef: persisted?.verseRef ?? verseRef,
            originalVerseRef: verseRef,
            snapshot: persisted ? snapshotFromDraft(persisted) : undefined,
            savedBaseline,
          });
          return next;
        });
        if (
          persisted &&
          editDraftHasChanges(
            {
              body: persisted.body,
              tags: persisted.tags,
              verseRef: persisted.verseRef,
            },
            savedBaseline,
          )
        ) {
          setEditorHasChanges((prev) => {
            if (prev.has(key)) return prev;
            const next = new Set(prev);
            next.add(key);
            return next;
          });
        }
        if (isPassage) {
          setOpenPassageKeys((prev) => new Set(prev).add(verseNumber));
          const passageVerses = getSelectedVersesForPassageAnchor(verseNumber);
          setViewSelectedVerses((prev) => {
            const next = new Set(prev);
            for (const v of passageVerses) next.add(v);
            return next;
          });
          setIsPassageSelection(true);
        } else {
          setOpenVerseKeys((prev) => new Set(prev).add(verseNumber));
          setViewSelectedVerses((prev) => new Set(prev).add(verseNumber));
          setIsPassageSelection(false);
        }
      });
    },
    [
      clearActiveEditorFocus,
      gateReadModeEditor,
      getSelectedVersesForPassageAnchor,
      markTargetActive,
      passageNotesByAnchor,
      singleVerseNotes,
    ],
  );

  const startCreatingPassageNote = useCallback(
    (verseRef: VerseRef) => {
      gateReadModeEditor(() => {
        clearActiveEditorFocus();
        markTargetActive(targetFromVerseRef(verseRef));
        addNewDraft(verseRef);
        setIsPassageSelection(true);
        if (verseRef.startVerse !== verseRef.endVerse) {
          closePassagesIntersectingRange(
            verseRef.startVerse,
            verseRef.endVerse,
          );
        }
      });
    },
    [
      addNewDraft,
      clearActiveEditorFocus,
      closePassagesIntersectingRange,
      gateReadModeEditor,
      markTargetActive,
    ],
  );

  const resolveCurrentFocusTarget = useCallback((): FocusTarget | null => {
    const activeEditorKey = activeEditorKeyRef.current;
    if (activeEditorKey) {
      const slot = openEditorsRef.current.get(activeEditorKey);
      if (slot) {
        return targetFromVerseRef(slot.verseRef);
      }
    }

    if (selectionStart !== null && selectionEnd !== null) {
      return targetFromSelection(
        Math.min(selectionStart, selectionEnd),
        Math.max(selectionStart, selectionEnd),
        verseToPassageAnchor,
        passageNotesByAnchor,
      );
    }

    const lastActiveTarget = lastActiveTargetRef.current;
    if (lastActiveTarget) {
      if (
        lastActiveTarget.kind === "verse" &&
        (openVerseKeys.has(lastActiveTarget.verseNumber) ||
          Array.from(openEditors.values()).some((slot) =>
            targetMatchesEditorSlot(lastActiveTarget, slot),
          ))
      ) {
        return lastActiveTarget;
      }

      if (
        lastActiveTarget.kind === "passage" &&
        (openPassageKeys.has(lastActiveTarget.anchorVerse) ||
          Array.from(openEditors.values()).some((slot) =>
            targetMatchesEditorSlot(lastActiveTarget, slot),
          ))
      ) {
        return lastActiveTarget;
      }
    }

    const fallbackTargets: FocusTarget[] = [];
    for (const slot of openEditors.values()) {
      fallbackTargets.push(targetFromVerseRef(slot.verseRef));
    }
    for (const verseNumber of openVerseKeys) {
      fallbackTargets.push(createVerseTarget(verseNumber));
    }
    for (const anchorVerse of openPassageKeys) {
      const passageVerses = Array.from(
        getSelectedVersesForPassageAnchor(anchorVerse),
      ).sort((a, b) => a - b);
      fallbackTargets.push(
        createPassageTarget(
          anchorVerse,
          passageVerses[0] ?? anchorVerse,
          passageVerses[passageVerses.length - 1] ?? anchorVerse,
        ),
      );
    }

    if (fallbackTargets.length === 0) return null;

    fallbackTargets.sort((a, b) => {
      const aStart = a.kind === "verse" ? a.verseNumber : a.startVerse;
      const bStart = b.kind === "verse" ? b.verseNumber : b.startVerse;
      return aStart - bStart;
    });
    return fallbackTargets[0] ?? null;
  }, [
    getSelectedVersesForPassageAnchor,
    openEditors,
    openPassageKeys,
    openVerseKeys,
    passageNotesByAnchor,
    selectionEnd,
    selectionStart,
    verseToPassageAnchor,
  ]);

  const handleEditorFocus = useCallback(
    (key: string) => {
      if (!openEditorsRef.current.has(key)) return;
      activeEditorKeyRef.current = key;
      const slot = openEditorsRef.current.get(key);
      if (!slot) return;
      markTargetActive(targetFromVerseRef(slot.verseRef));
    },
    [markTargetActive],
  );

  const normalizeForFocusMode = useCallback(() => {
    const target = resolveCurrentFocusTarget();
    if (!target) return;

    const dirtyEditorKeys = editorHasChangesRef.current;
    const nextEditors = new Map<string, EditorSlot>();
    for (const [key, slot] of openEditorsRef.current) {
      if (targetMatchesEditorSlot(target, slot) || dirtyEditorKeys.has(key)) {
        nextEditors.set(key, slot);
      }
    }

    const nextDirtyEditors = new Set<string>();
    for (const key of dirtyEditorKeys) {
      if (nextEditors.has(key)) {
        nextDirtyEditors.add(key);
      }
    }

    activeEditorKeyRef.current =
      activeEditorKeyRef.current && nextEditors.has(activeEditorKeyRef.current)
        ? activeEditorKeyRef.current
        : null;
    lastActiveTargetRef.current = target;
    setCurrentFocusTarget((prev) =>
      areFocusTargetsEqual(prev, target) ? prev : target,
    );

    setOpenEditors(nextEditors);
    setEditorHasChanges(nextDirtyEditors);

    if (target.kind === "verse") {
      setOpenVerseKeys(new Set([target.verseNumber]));
      setOpenPassageKeys(new Set());
      setViewSelectedVerses(new Set([target.verseNumber]));
      setIsPassageSelection(false);
      return;
    }

    setOpenVerseKeys(new Set());
    setOpenPassageKeys(new Set([target.anchorVerse]));
    setViewSelectedVerses(
      getSelectedVersesForTarget(target, passageNotesByAnchor),
    );
    setIsPassageSelection(true);
  }, [passageNotesByAnchor, resolveCurrentFocusTarget]);

  return {
    selectedVerses,
    passageDraftVerses,
    expandedPassageRanges,
    hasDirtyEditors,
    notifyEditorDirty,
    hoveredVerse,
    hoveredSingleBubble,
    hoveredPassageBubble,
    openVerseKeys,
    openPassageKeys,
    openEditors,
    currentFocusTarget,
    editingNoteIds,
    newDraftsByAnchor,
    editComposersByAnchor,
    savedEditOverrides,
    retargetingEditorKey,
    inPlaceRetargetActive,
    isPassageSelection,
    containerRef,
    isDragging,
    isInSelection,
    handleVerseMouseDown,
    handleMouseEnter,
    handleMouseLeave,
    handleMouseUp,
    handleSingleBubbleMouseEnter,
    handleSingleBubbleMouseLeave,
    handlePassageBubbleMouseEnter,
    handlePassageBubbleMouseLeave,
    handleAddNote,
    handleSaveNew,
    retargetNewDraft,
    retargetEditNote,
    handleSaveEdit,
    handleDelete,
    handleNoteDeleteCleanup,
    handleClickAway,
    requestClearSelection,
    cancelEditor,
    openVerseNotes,
    closeVerseNotes,
    openPassageNotes,
    closePassageNotes,
    startEditingNote,
    startCreatingPassageNote,
    handleEditorFocus,
    normalizeForFocusMode,
    setViewModeWithNotesReset,
  };
}

const INTERACTIVE_SURFACE_SELECTORS = [
  "[data-note-trigger]",
  "[data-note-surface]",
  "[data-verse-number]",
  "[data-verse-nudge]",
  "[data-highlight-popover]",
  "[data-highlight-toolbar]",
] as const;

const DISMISS_EXEMPT_SELECTOR = "[data-passage-dismiss-exempt]";

function isInsideInteractiveSurface(event: MouseEvent): boolean {
  const path = event.composedPath();
  return path.some(
    (node) =>
      node instanceof Element &&
      INTERACTIVE_SURFACE_SELECTORS.some((sel) => node.matches(sel)),
  );
}

function isInsideDismissExemptChrome(event: MouseEvent): boolean {
  const path = event.composedPath();
  return path.some(
    (node) => node instanceof Element && node.matches(DISMISS_EXEMPT_SELECTOR),
  );
}
