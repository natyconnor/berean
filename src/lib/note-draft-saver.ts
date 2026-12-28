import type { Id } from "../../convex/_generated/dataModel";
import {
  NOTE_DRAFT_ACK_MS,
  NOTE_DRAFT_IDLE_MS,
  editDraftHasChanges,
  markLocalDraftDeleted,
  readLocalDraft,
  shouldKeepDraftOnLeave,
  shouldPersistNewDraft,
  takeDiscardOnUnmount,
  verseRefFromDraft,
  writeLocalDraft,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import { registerNoteDraftFlusher } from "@/lib/note-draft-flush";
import type { NoteBody } from "@/lib/note-inline-content";
import { checkedNow } from "@/lib/server-clock";
import type { VerseRef } from "@/lib/verse-ref-utils";

const RETRY_START_MS = 2000;
const RETRY_MAX_MS = 15000;

/** What the editor holds now. */
export interface OpenNote {
  /** Off when the editor has nowhere to keep a draft. */
  enabled: boolean;
  /** The draft's key: one per new editor, or one per saved note. */
  clientKey: string;
  noteId?: Id<"notes">;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  /** The saved note being edited. Omit for a new note. */
  savedNote?: SavedNoteBaseline;
  /** The latest text has reached the server. */
  onDraftSaveSuccess?: () => void;
}

type DraftWrite = Pick<
  OpenNote,
  "clientKey" | "noteId" | "body" | "tags" | "verseRef"
>;

/** Where drafts are saved. */
export interface NoteDraftBackend {
  /** Undefined while loading: nothing is kept on this device until then. */
  userId: string | undefined;
  upsert: (draft: DraftWrite & { clientUpdatedAt: number }) => Promise<unknown>;
  remove: (draft: { clientKey: string }) => Promise<unknown>;
  connection: {
    connectionState: () => { isWebSocketConnected: boolean };
    subscribeToConnectionState: (
      listener: (state: { isWebSocketConnected: boolean }) => void,
    ) => () => void;
  };
}

function contentSignature(
  draft: Omit<DraftWrite, "clientKey" | "noteId"> & { noteId?: string },
): string {
  return [
    JSON.stringify(draft.body),
    draft.tags.join("\0"),
    draft.verseRef.book,
    String(draft.verseRef.chapter),
    String(draft.verseRef.startVerse),
    String(draft.verseRef.endVerse),
    draft.verseRef.scope ?? "",
    draft.noteId ?? "",
  ].join("|");
}

/** Changes whenever `NoteDraftSaver.noteChanged` has something to look at. */
export function openNoteSignature(note: OpenNote): string {
  return [note.enabled, note.clientKey, contentSignature(note)].join("|");
}

/** The editor that opened each draft last, open or closed. */
const lastOpened = new Map<string, NoteDraftSaver>();

/**
 * Saves the draft in one open note editor. `useNoteDraftAutosave` connects it
 * to React. It promises that:
 *
 * - Every change is kept on this device at once, marked unsynced until the
 *   server has that exact version.
 * - The server gets the draft after a pause in typing, or at once when the
 *   editor closes, the page is hidden, or `flush` is called.
 * - One save is sent at a time. Changes made meanwhile go in one more save.
 * - A failed save is retried with the latest text: after a growing delay, on
 *   reconnect, and even after the editor has closed. Opening the draft again
 *   ends the closed editor's retries, so its old text can't replace newer text.
 * - An unanswered save is reported as failed but not sent again, because
 *   Convex itself sends it once it reconnects.
 * - A discarded or emptied draft is deleted, and a late answer to an earlier
 *   save can't bring it back.
 */
export class NoteDraftSaver {
  private note: OpenNote;
  private backend: NoteDraftBackend;
  private readonly onFailedChange: (failed: boolean) => void;

  /** The draft `noteChanged` last saw. A new key starts over. */
  private openKey: string | null = null;
  private lastSeen: string | null = null;
  /** This draft has been worth saving, so there may be a copy to delete. */
  private mayBeStored = false;
  private discarded = false;
  private closed = false;
  /** This editor closed, and the same draft was opened in another one. */
  private replaced = false;

  /** The note has changes the server hasn't confirmed. */
  private unsaved = false;
  private failed = false;
  private awaitingAnswer = false;
  /** Ends with the last save asked for. The next one waits for it. */
  private queue: Promise<void> = Promise.resolve();
  /** Tell each waiting `flush` that the save failed. */
  private readonly flushFailed = new Set<() => void>();

  private idleTimer: number | undefined;
  private answerTimer: number | undefined;
  private retryTimer: number | undefined;
  private retryDelay = RETRY_START_MS;

  constructor(
    note: OpenNote,
    backend: NoteDraftBackend,
    onFailedChange: (failed: boolean) => void,
  ) {
    this.note = note;
    this.backend = backend;
    this.onFailedChange = onFailedChange;
  }

  /** Give the saver what the editor holds now. Saves read the latest. */
  update(note: OpenNote, backend: NoteDraftBackend): void {
    this.note = note;
    this.backend = backend;
  }

  /** The editor opened. Returns what to call when it closes. */
  start(): () => void {
    this.openKey = null;
    this.closed = false;
    this.replaced = false;
    const unregisterFlusher = registerNoteDraftFlusher(() => this.enqueue());
    const saveUnsaved = () => {
      if (this.hasUnsavedDraft()) void this.enqueue();
    };
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") saveUnsaved();
    };
    const retryFailed = () => {
      if (this.failed && !this.awaitingAnswer) void this.enqueue();
    };
    let sawDisconnect = false;
    const unsubscribeConnection =
      this.backend.connection.subscribeToConnectionState((state) => {
        if (!state.isWebSocketConnected) {
          sawDisconnect = true;
          if (this.awaitingAnswer) this.reportUnanswered();
          return;
        }
        if (!sawDisconnect) return;
        sawDisconnect = false;
        retryFailed();
      });
    window.addEventListener("pagehide", saveUnsaved);
    document.addEventListener("visibilitychange", saveWhenHidden);
    window.addEventListener("online", retryFailed);

    return () => {
      this.closed = true;
      unregisterFlusher();
      unsubscribeConnection();
      window.removeEventListener("pagehide", saveUnsaved);
      document.removeEventListener("visibilitychange", saveWhenHidden);
      window.removeEventListener("online", retryFailed);
      this.clearIdleTimer();
      this.clearRetryTimer();
      this.stopAwaitingAnswer();

      const { clientKey } = this.note;
      if (this.discarded || takeDiscardOnUnmount(clientKey)) {
        this.discarded = true;
        this.deleteDiscarded(clientKey);
        return;
      }
      saveUnsaved();
    };
  }

  /** Call after `update` when `openNoteSignature` changed. */
  noteChanged(): void {
    const { note } = this;
    if (note.clientKey !== this.openKey) this.openDraft(note.clientKey);
    const signature = openNoteSignature(note);
    if (signature === this.lastSeen) return;
    this.clearIdleTimer();
    if (!note.enabled) return;

    const justOpened = this.lastSeen === null;
    this.lastSeen = signature;

    if (this.isWorthSaving()) {
      this.mayBeStored = true;
      const local = this.readLocal(note.clientKey);
      const localMatches =
        local !== null && contentSignature(local) === contentSignature(note);
      if (justOpened) {
        if (local && localMatches && !local.synced) {
          // Left before it reached the server last time.
          this.unsaved = true;
          void this.enqueue();
          return;
        }
        // Opening a draft isn't a change, unless it moved to another range.
        if (!local || localMatches) return;
        // Other text than a synced copy here is newer text from the server.
        const { noteId, verseRef } = note;
        const localAtRange = contentSignature({ ...local, noteId, verseRef });
        if (local.synced && localAtRange !== contentSignature(note)) return;
      }
      this.unsaved = true;
      this.writeLocal(note, { synced: false, updatedAt: checkedNow() });
    } else {
      if (!this.mayBeStored) return;
      this.deleteLocal(note.clientKey);
      this.unsaved = true;
    }

    this.idleTimer = window.setTimeout(() => {
      void this.enqueue();
    }, NOTE_DRAFT_IDLE_MS);
  }

  /** Save now. False when that fails or goes unanswered for too long. */
  readonly flush = (): Promise<boolean> =>
    new Promise((resolve) => {
      const finish = (saved: boolean) => {
        this.flushFailed.delete(onFailed);
        resolve(saved);
      };
      const onFailed = () => finish(false);
      this.flushFailed.add(onFailed);
      this.enqueue().then(() => finish(!this.failed), onFailed);
    });

  readonly hasUnsavedDraft = (): boolean => this.unsaved || this.failed;

  /** Stop saving, and delete the draft when the editor closes. */
  readonly discardOnClose = (): void => {
    this.discarded = true;
  };

  private openDraft(clientKey: string): void {
    const previous = lastOpened.get(clientKey);
    if (previous?.closed && previous.openKey === clientKey) {
      previous.replaced = true;
    }
    lastOpened.set(clientKey, this);
    this.openKey = clientKey;
    this.lastSeen = null;
    this.mayBeStored = false;
    this.discarded = false;
    this.unsaved = false;
  }

  /** A new note with text, or an edit that differs from the saved note. */
  private isWorthSaving(): boolean {
    const { savedNote, ...current } = this.note;
    return savedNote
      ? editDraftHasChanges(current, savedNote)
      : shouldPersistNewDraft(current.body);
  }

  private enqueue(): Promise<void> {
    const save = () => this.save();
    const next = this.queue.then(save, save);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private save(): Promise<void> {
    const { note } = this;
    if (this.discarded || !note.enabled) return Promise.resolve();
    // The editor open now saves the copy kept on this device.
    if (this.replaced && this.backend.userId) return Promise.resolve();
    if (!this.isWorthSaving() || !shouldKeepDraftOnLeave(note.body)) {
      return this.deleteDraft(note.clientKey);
    }
    if (!this.hasUnsavedDraft()) return Promise.resolve();
    return this.send({
      clientKey: note.clientKey,
      ...(note.noteId ? { noteId: note.noteId } : {}),
      body: note.body,
      tags: [...note.tags],
      verseRef: verseRefFromDraft(note.verseRef),
    });
  }

  private async send(sent: DraftWrite): Promise<void> {
    this.awaitAnswer();
    try {
      await this.backend.upsert({ ...sent, clientUpdatedAt: checkedNow() });
      this.stopAwaitingAnswer();
      if (this.replaced) return;
      if (this.discarded) {
        this.deleteDiscarded(sent.clientKey);
        return;
      }
      if (contentSignature(this.note) !== contentSignature(sent)) {
        this.unsaved = true;
        void this.enqueue();
        return;
      }
      this.unsaved = false;
      this.writeLocal(sent, {
        synced: true,
        updatedAt: this.readLocal(sent.clientKey)?.updatedAt ?? checkedNow(),
      });
      this.saveWorked();
      this.note.onDraftSaveSuccess?.();
    } catch {
      this.stopAwaitingAnswer();
      if (this.replaced) return;
      if (this.discarded) {
        this.deleteDiscarded(sent.clientKey);
        return;
      }
      this.setFailed(true);
      this.retryLater();
    }
  }

  /** The draft lost its text, or an edit went back to the saved note. */
  private async deleteDraft(clientKey: string): Promise<void> {
    this.deleteLocal(clientKey);
    this.unsaved = false;
    if (!this.mayBeStored) return;
    try {
      await this.backend.remove({ clientKey });
      this.saveWorked();
    } catch {
      this.setFailed(true);
    }
  }

  private deleteDiscarded(clientKey: string): void {
    this.deleteLocal(clientKey);
    void this.backend.remove({ clientKey }).catch(() => undefined);
  }

  private saveWorked(): void {
    this.setFailed(false);
    this.retryDelay = RETRY_START_MS;
  }

  private setFailed(failed: boolean): void {
    this.failed = failed;
    this.onFailedChange(failed);
  }

  private retryLater(): void {
    this.clearRetryTimer();
    this.retryTimer = window.setTimeout(() => {
      void this.enqueue();
    }, this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX_MS);
  }

  /** Convex holds a save while offline, so it may never be rejected. */
  private awaitAnswer(): void {
    this.awaitingAnswer = true;
    if (!this.backend.connection.connectionState().isWebSocketConnected) {
      this.reportUnanswered();
    }
    window.clearTimeout(this.answerTimer);
    this.answerTimer = window.setTimeout(() => {
      if (this.awaitingAnswer) this.reportUnanswered();
    }, NOTE_DRAFT_ACK_MS);
  }

  private stopAwaitingAnswer(): void {
    this.awaitingAnswer = false;
    window.clearTimeout(this.answerTimer);
  }

  private reportUnanswered(): void {
    this.setFailed(true);
    for (const onFailed of [...this.flushFailed]) onFailed();
  }

  private clearIdleTimer(): void {
    window.clearTimeout(this.idleTimer);
  }

  private clearRetryTimer(): void {
    window.clearTimeout(this.retryTimer);
  }

  private readLocal(clientKey: string) {
    const { userId } = this.backend;
    return userId ? readLocalDraft(userId, clientKey) : null;
  }

  private writeLocal(
    draft: DraftWrite,
    { synced, updatedAt }: { synced: boolean; updatedAt: number },
  ): void {
    const { userId } = this.backend;
    if (!userId) return;
    writeLocalDraft(userId, {
      clientKey: draft.clientKey,
      noteId: draft.noteId,
      body: draft.body,
      tags: draft.tags,
      verseRef: draft.verseRef,
      updatedAt,
      synced,
    });
  }

  private deleteLocal(clientKey: string): void {
    const { userId } = this.backend;
    if (userId) markLocalDraftDeleted(userId, clientKey);
  }
}
