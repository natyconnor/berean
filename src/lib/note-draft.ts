import { getStorage } from "@/lib/browser-storage";
import {
  noteBodyHasSubstantiveContent,
  noteBodyToPlainText,
  type NoteBody,
} from "@/lib/note-inline-content";
import { checkedNow } from "@/lib/server-clock";
import { normalizeTags } from "@/lib/tag-utils";
import type { VerseRef } from "@/lib/verse-ref-utils";

/** Designer copy. Straight apostrophe, no period. */
export const NOTE_DRAFT_SAVE_ERROR =
  "Couldn't save, check your network connection";

/** Idle time before a Convex write. Typing must not save every key. */
export const NOTE_DRAFT_IDLE_MS = 1500;

/** A write that has not been acknowledged by then is treated as failed. */
export const NOTE_DRAFT_ACK_MS = 2000;

const STORAGE_PREFIX = "berean:note-draft:";
const DELETED_PREFIX = "berean:note-draft-deleted:";
const NEW_PREFIX = "new/";
const EDIT_PREFIX = "edit/";

const localDraftListeners = new Set<() => void>();
let localDraftsEpoch = 0;

function notifyLocalDrafts(): void {
  localDraftsEpoch += 1;
  for (const listener of localDraftListeners) listener();
}

function onWindowStorage(event: StorageEvent): void {
  if (!event.key) return;
  if (
    event.key.startsWith(STORAGE_PREFIX) ||
    event.key.startsWith(DELETED_PREFIX)
  ) {
    notifyLocalDrafts();
  }
}

export function subscribeLocalDrafts(onStoreChange: () => void): () => void {
  if (localDraftListeners.size === 0 && typeof window !== "undefined") {
    window.addEventListener("storage", onWindowStorage);
  }
  localDraftListeners.add(onStoreChange);
  return () => {
    localDraftListeners.delete(onStoreChange);
    if (localDraftListeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onWindowStorage);
    }
  };
}

export function getLocalDraftsEpoch(): number {
  return localDraftsEpoch;
}

export type LocalNoteDraft = {
  clientKey: string;
  noteId?: string;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  updatedAt: number;
  synced: boolean;
};

export type SavedNoteBaseline = {
  body?: NoteBody;
  content: string;
  tags: readonly string[];
  verseRef: VerseRef;
};

export type PersistableDraft = {
  clientKey: string;
  noteId?: string;
  body: NoteBody;
  content: string;
  tags: string[];
  verseRef: VerseRef;
  updatedAt: number;
  /** Not in the server's list: it is still loading, or has no such draft. */
  onlyOnDevice?: true;
};

export function newDraftClientKey(
  book: string,
  chapter: number,
  editorKey: string,
): string {
  return `${NEW_PREFIX}${encodeURIComponent(book)}/${chapter}/${editorKey}`;
}

/** One unfinished new chapter note per chapter; every device shares this key. */
export function chapterNewDraftClientKey(
  book: string,
  chapter: number,
): string {
  return newDraftClientKey(book, chapter, "chapter");
}

/**
 * A key no other draft has, for a new note started before the server's drafts
 * load. One of those may use the usual key, and saving under it would replace
 * that draft's text.
 */
export function separateDraftClientKey(ref: {
  book: string;
  chapter: number;
}): string {
  return newDraftClientKey(ref.book, ref.chapter, crypto.randomUUID());
}

export function editDraftClientKey(noteId: string): string {
  return `${EDIT_PREFIX}${noteId}`;
}

export function parseNewDraftClientKey(
  clientKey: string,
): { book: string; chapter: number; editorKey: string } | null {
  if (!clientKey.startsWith(NEW_PREFIX)) return null;
  const parts = clientKey.slice(NEW_PREFIX.length).split("/");
  if (parts.length < 3) return null;
  const chapter = Number(parts[1]);
  if (!Number.isFinite(chapter)) return null;
  return {
    book: decodeURIComponent(parts[0]),
    chapter,
    editorKey: parts.slice(2).join("/"),
  };
}

export function noteIdFromEditDraftClientKey(clientKey: string): string | null {
  if (!clientKey.startsWith(EDIT_PREFIX)) return null;
  const noteId = clientKey.slice(EDIT_PREFIX.length);
  return noteId.length > 0 ? noteId : null;
}

export function verseRefFromDraft(draft: {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  scope?: "chapter";
}): VerseRef {
  return {
    book: draft.book,
    chapter: draft.chapter,
    startVerse: draft.startVerse,
    endVerse: draft.endVerse,
    ...(draft.scope === "chapter" ? { scope: "chapter" as const } : {}),
  };
}

export function verseRefsEqual(a: VerseRef, b: VerseRef): boolean {
  return (
    a.book === b.book &&
    a.chapter === b.chapter &&
    a.startVerse === b.startVerse &&
    a.endVerse === b.endVerse &&
    (a.scope ?? undefined) === (b.scope ?? undefined)
  );
}

/**
 * In-memory identity of a draft's span ("John:3:16:16:verse"), used to match
 * drafts against open editors. Never persisted.
 */
export function spanKeyForRef(ref: VerseRef): string {
  return [
    ref.book,
    ref.chapter,
    ref.startVerse,
    ref.endVerse,
    ref.scope ?? "verse",
  ].join(":");
}

export function shouldPersistNewDraft(body: NoteBody): boolean {
  return noteBodyHasSubstantiveContent(body);
}

export function editDraftHasChanges(
  current: { body: NoteBody; tags: readonly string[]; verseRef: VerseRef },
  saved: SavedNoteBaseline,
): boolean {
  const currentText = noteBodyToPlainText(current.body);
  const savedText = saved.body
    ? noteBodyToPlainText(saved.body)
    : saved.content;
  if (currentText !== savedText) return true;
  const currentTags = normalizeTags([...current.tags]);
  const savedTags = normalizeTags([...saved.tags]);
  if (
    currentTags.length !== savedTags.length ||
    currentTags.some((tag, index) => tag !== savedTags[index])
  ) {
    return true;
  }
  return !verseRefsEqual(current.verseRef, saved.verseRef);
}

/** F5 / F20: leaving without real text deletes the draft. */
export function shouldKeepDraftOnLeave(body: NoteBody): boolean {
  return noteBodyHasSubstantiveContent(body);
}

export function snapshotFromDraft(draft: {
  content: string;
  body: NoteBody;
  tags: readonly string[];
}): { body: string; tags: string[]; noteBody: NoteBody } {
  return {
    body: draft.content,
    tags: [...draft.tags],
    noteBody: draft.body,
  };
}

export function localDraftStorageKey(
  userId: string,
  clientKey: string,
): string {
  return `${STORAGE_PREFIX}${userId}:${clientKey}`;
}

export function localDraftDeletedStorageKey(
  userId: string,
  clientKey: string,
): string {
  return `${DELETED_PREFIX}${userId}:${clientKey}`;
}

function storagePrefixForUser(userId: string): string {
  return `${STORAGE_PREFIX}${userId}:`;
}

function storage(): Storage | null {
  return getStorage("local");
}

export function listLocalDraftsForChapter(
  userId: string,
  book: string,
  chapter: number,
): LocalNoteDraft[] {
  const store = storage();
  if (!store) return [];
  const prefix = storagePrefixForUser(userId);
  const drafts: LocalNoteDraft[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (!key || !key.startsWith(prefix)) continue;
    const clientKey = key.slice(prefix.length);
    const draft = readLocalDraft(userId, clientKey);
    if (!draft) continue;
    if (draft.verseRef.book !== book || draft.verseRef.chapter !== chapter) {
      continue;
    }
    drafts.push(draft);
  }
  return drafts;
}

export function readLocalDraft(
  userId: string,
  clientKey: string,
): LocalNoteDraft | null {
  const store = storage();
  if (!store) return null;
  const raw = store.getItem(localDraftStorageKey(userId, clientKey));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalNoteDraft>;
    if (
      parsed.clientKey !== clientKey ||
      typeof parsed.updatedAt !== "number" ||
      !parsed.body ||
      !parsed.verseRef ||
      !Array.isArray(parsed.tags)
    ) {
      return null;
    }
    return {
      clientKey,
      noteId: typeof parsed.noteId === "string" ? parsed.noteId : undefined,
      body: parsed.body,
      tags: parsed.tags,
      verseRef: parsed.verseRef,
      updatedAt: parsed.updatedAt,
      synced: parsed.synced === true,
    };
  } catch {
    return null;
  }
}

export function writeLocalDraft(userId: string, draft: LocalNoteDraft): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(localDraftDeletedStorageKey(userId, draft.clientKey));
    store.setItem(
      localDraftStorageKey(userId, draft.clientKey),
      JSON.stringify(draft),
    );
  } catch {
    // quota / private mode
  }
  notifyLocalDrafts();
}

export function clearLocalDraft(userId: string, clientKey: string): void {
  const store = storage();
  if (!store) return;
  const key = localDraftStorageKey(userId, clientKey);
  try {
    if (store.getItem(key) === null) return;
    store.removeItem(key);
  } catch {
    return;
  }
  notifyLocalDrafts();
}

/** Hide this draft until the server row is gone or is newer than this delete. */
export function markLocalDraftDeleted(userId: string, clientKey: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(localDraftStorageKey(userId, clientKey));
    store.setItem(
      localDraftDeletedStorageKey(userId, clientKey),
      JSON.stringify({ clientKey, deletedAt: checkedNow() }),
    );
  } catch {
    // quota / private mode
  }
  notifyLocalDrafts();
}

export function listLocalDeletedAtByClientKey(
  userId: string,
): Map<string, number> {
  const store = storage();
  if (!store) return new Map();
  const prefix = `${DELETED_PREFIX}${userId}:`;
  const deleted = new Map<string, number>();
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (!key || !key.startsWith(prefix)) continue;
    const clientKey = key.slice(prefix.length);
    const raw = store.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as { deletedAt?: number };
      if (typeof parsed.deletedAt !== "number") continue;
      deleted.set(clientKey, parsed.deletedAt);
    } catch {
      // ignore corrupt tombstones
    }
  }
  return deleted;
}

const discardOnUnmountKeys = new Set<string>();

/** Drop the device copy of an edit draft whose saved note is gone. */
export function markDraftForDiscard(
  clientKey: string,
  userId?: string | null,
): void {
  if (userId) clearLocalDraft(userId, clientKey);
  discardOnUnmountKeys.add(clientKey);
}

export function takeDiscardOnUnmount(clientKey: string): boolean {
  return discardOnUnmountKeys.delete(clientKey);
}

export function isOrphanEditDraft(
  draft: { clientKey: string; noteId?: string },
  liveNoteIds: ReadonlySet<string>,
): boolean {
  const noteId = draft.noteId ?? noteIdFromEditDraftClientKey(draft.clientKey);
  return noteId !== null && !liveNoteIds.has(noteId);
}

function localToPersistable(local: LocalNoteDraft): PersistableDraft {
  return {
    clientKey: local.clientKey,
    noteId: local.noteId,
    body: local.body,
    content: noteBodyToPlainText(local.body),
    tags: local.tags,
    verseRef: local.verseRef,
    updatedAt: local.updatedAt,
  };
}

export function persistableFromServerDraft(draft: {
  clientKey: string;
  noteId?: string;
  content: string;
  body: NoteBody;
  tags: readonly string[];
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number;
  scope?: "chapter";
  updatedAt: number;
}): PersistableDraft {
  return {
    clientKey: draft.clientKey,
    noteId: draft.noteId,
    body: draft.body,
    content: draft.content,
    tags: [...draft.tags],
    verseRef: verseRefFromDraft(draft),
    updatedAt: draft.updatedAt,
  };
}

function isLocallyDeleted(
  clientKey: string,
  deletedAtByClientKey: ReadonlyMap<string, number>,
  serverUpdatedAt?: number,
): boolean {
  const deletedAt = deletedAtByClientKey.get(clientKey);
  if (deletedAt === undefined) return false;
  if (serverUpdatedAt !== undefined && serverUpdatedAt > deletedAt) {
    return false;
  }
  return true;
}

/**
 * One list for rings, hydrate, and reopen: server rows and unsynced local
 * copies, minus local deletions. The unsynced copy is flushed on open, so the
 * last device to reconnect wins.
 *
 * A synced local copy never stands in for the server's row. While the list
 * loads, another device may have a newer version; once it has loaded without
 * that row, the draft was finished or deleted elsewhere.
 */
export function mergeChapterDrafts(args: {
  server: readonly PersistableDraft[] | null;
  locals: readonly LocalNoteDraft[];
  deletedAtByClientKey: ReadonlyMap<string, number>;
  liveNoteIds: ReadonlySet<string> | null;
}): PersistableDraft[] {
  const byKey = new Map<string, PersistableDraft>();
  const localByKey = new Map<string, LocalNoteDraft>();
  for (const local of args.locals) {
    localByKey.set(local.clientKey, local);
  }

  if (args.server) {
    for (const row of args.server) {
      if (args.liveNoteIds && isOrphanEditDraft(row, args.liveNoteIds)) {
        continue;
      }
      if (
        isLocallyDeleted(
          row.clientKey,
          args.deletedAtByClientKey,
          row.updatedAt,
        )
      ) {
        continue;
      }
      const local = localByKey.get(row.clientKey);
      if (local && !local.synced) {
        byKey.set(row.clientKey, localToPersistable(local));
      } else {
        byKey.set(row.clientKey, row);
      }
    }
  }

  for (const local of args.locals) {
    if (local.synced || byKey.has(local.clientKey)) continue;
    if (args.liveNoteIds && isOrphanEditDraft(local, args.liveNoteIds)) {
      continue;
    }
    if (isLocallyDeleted(local.clientKey, args.deletedAtByClientKey)) {
      continue;
    }
    byKey.set(local.clientKey, {
      ...localToPersistable(local),
      onlyOnDevice: true,
    });
  }

  return Array.from(byKey.values());
}

/**
 * New drafts to open when a chapter loads. Every unfinished new note gets its
 * own editor, including ranges and a second note on a verse that already has
 * a saved note. Skips edit drafts (those open from Edit), chapter drafts
 * (slice 4), empty bodies, spans that already have an open editor (F13), and
 * older rows on the same span (F14).
 */
export function newDraftsToOpen(args: {
  drafts: PersistableDraft[];
  openClientKeys: ReadonlySet<string>;
  openSpans: ReadonlySet<string>;
}): PersistableDraft[] {
  const newestBySpan = new Map<string, PersistableDraft>();
  for (const draft of args.drafts) {
    if (draft.noteId) continue;
    if (isChapterDraft(draft)) continue;
    if (!noteBodyHasSubstantiveContent(draft.body, draft.content)) continue;
    const parsed = parseNewDraftClientKey(draft.clientKey);
    if (!parsed) continue;
    const span = spanKeyForRef(draft.verseRef);
    const existing = newestBySpan.get(span);
    if (!existing || draft.updatedAt > existing.updatedAt) {
      newestBySpan.set(span, draft);
    }
  }

  const toOpen: PersistableDraft[] = [];
  for (const draft of newestBySpan.values()) {
    if (args.openClientKeys.has(draft.clientKey)) continue;
    if (args.openSpans.has(spanKeyForRef(draft.verseRef))) continue;
    toOpen.push(draft);
  }
  return toOpen;
}

/**
 * Inclusive verse overlap on the same book, chapter, and scope. A range
 * editor still matches the note the other device saved on the original span.
 */
export function verseRefsOverlap(a: VerseRef, b: VerseRef): boolean {
  if (a.book !== b.book || a.chapter !== b.chapter) return false;
  if ((a.scope ?? "verse") !== (b.scope ?? "verse")) return false;
  return a.startVerse <= b.endVerse && b.startVerse <= a.endVerse;
}

/**
 * The keys of `drafts` the server has. Add them to `seen`, so a draft that
 * later leaves the server can be told from one that never reached it.
 */
export function noteDraftsOnServer(
  drafts: readonly PersistableDraft[],
  seen: Set<string>,
): Set<string> {
  const keys = new Set<string>();
  for (const draft of drafts) {
    if (draft.onlyOnDevice) continue;
    keys.add(draft.clientKey);
    seen.add(draft.clientKey);
  }
  return keys;
}

/**
 * F22 / F23: close the auto-opened editor when another device clicks Done:
 * its draft leaves the server and a note appears there. Keep it if this device
 * typed new text into that editor. A new note alone proves nothing, since it
 * may be another note on the same verses.
 */
export function shouldCloseForRemoteDone(args: {
  draftLeftServer: boolean;
  locallyEdited: boolean;
  noteAppearedOnSpan: boolean;
}): boolean {
  return args.draftLeftServer && args.noteAppearedOnSpan && !args.locallyEdited;
}

/**
 * Device copy whose text differs from the snapshot the auto-opened editor
 * loaded. Sync state does not matter: typing the server has already
 * acknowledged is still "typed something new". A range-only (or tag-only)
 * change is not, and a copy that still matches the snapshot is not either.
 */
export function draftHasLocalEdits(
  local: LocalNoteDraft | null | undefined,
  opened: { body?: string },
): boolean {
  if (!local) return false;
  return noteBodyToPlainText(local.body) !== (opened.body ?? "");
}

export type DraftRingKind = "verse" | "range";

export function isChapterDraft(draft: {
  verseRef: { scope?: "chapter" };
}): boolean {
  return draft.verseRef.scope === "chapter";
}

function draftHasText(draft: PersistableDraft): boolean {
  return noteBodyHasSubstantiveContent(draft.body, draft.content);
}

function coversVerse(draft: PersistableDraft, verseNumber: number): boolean {
  return (
    verseNumber >= draft.verseRef.startVerse &&
    verseNumber <= draft.verseRef.endVerse
  );
}

function isRangeDraft(draft: PersistableDraft): boolean {
  return draft.verseRef.startVerse !== draft.verseRef.endVerse;
}

/**
 * Closed-verse ring for F6 / F7 / F9 / F10. Chapter drafts use the
 * chapter-button ring instead. One ring per verse; a covering range
 * draft uses the range colour.
 */
export function draftRingKindForVerse(
  drafts: readonly PersistableDraft[],
  verseNumber: number,
): DraftRingKind | null {
  let verse = false;
  for (const draft of drafts) {
    if (isChapterDraft(draft) || !draftHasText(draft)) continue;
    if (!coversVerse(draft, verseNumber)) continue;
    if (isRangeDraft(draft)) return "range";
    verse = true;
  }
  return verse ? "verse" : null;
}

export function editDraftNoteIds(
  drafts: readonly PersistableDraft[],
): Set<string> {
  const ids = new Set<string>();
  for (const draft of drafts) {
    if (!draft.noteId) continue;
    if (!draftHasText(draft)) continue;
    ids.add(draft.noteId);
  }
  return ids;
}

/** Chapter-button ring: any chapter-scoped draft with real text. */
export function chapterHasDraftRing(
  drafts: readonly PersistableDraft[],
): boolean {
  return drafts.some((draft) => isChapterDraft(draft) && draftHasText(draft));
}

/**
 * The one unfinished new chapter note for this chapter. Newest row wins
 * when two client keys exist; callers reuse that key instead of starting
 * another draft.
 */
export function newestChapterNewDraft(
  drafts: readonly PersistableDraft[],
): PersistableDraft | null {
  let newest: PersistableDraft | null = null;
  for (const draft of drafts) {
    if (draft.noteId) continue;
    if (!isChapterDraft(draft) || !draftHasText(draft)) continue;
    if (!newest || draft.updatedAt > newest.updatedAt) newest = draft;
  }
  return newest;
}
