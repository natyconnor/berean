import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useConvex, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { NoteBody } from "@/lib/note-inline-content";
import {
  NOTE_DRAFT_ACK_MS,
  NOTE_DRAFT_IDLE_MS,
  editDraftHasChanges,
  markLocalDraftDeleted,
  readLocalDraft,
  shouldKeepDraftOnLeave,
  shouldPersistNewDraft,
  takeDiscardOnUnmount,
  writeLocalDraft,
  type SavedNoteBaseline,
} from "@/lib/note-draft";
import { registerNoteDraftFlusher } from "@/lib/note-draft-flush";
import type { VerseRef } from "@/lib/verse-ref-utils";

const RETRY_START_MS = 2000;
const RETRY_MAX_MS = 15000;

type UnmountAction = "flush" | "discard";

type DraftWrite = {
  clientKey: string;
  noteId?: Id<"notes">;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
};

function writeSignature(draft: DraftWrite): string {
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

export function useNoteDraftAutosave(args: {
  enabled: boolean;
  clientKey: string;
  noteId?: Id<"notes">;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  savedNote?: SavedNoteBaseline;
  onDraftSaveSuccess?: (attempt: number) => void;
}): {
  saveFailed: boolean;
  getSaveAttempt: () => number;
  hasUnsavedDraft: () => boolean;
  discardOnUnmount: () => void;
  keepDraftOnUnmount: () => void;
  flush: () => Promise<boolean>;
} {
  const convex = useConvex();
  const me = useQuery(api.users.getMe);
  const userId = me?.id;
  const upsertDraft = useMutation(api.noteDrafts.upsert);
  const removeDraft = useMutation(api.noteDrafts.remove);
  const [saveFailed, setSaveFailed] = useState(false);

  const unmountActionRef = useRef<UnmountAction>("flush");
  const discardedRef = useRef(false);
  const argsRef = useRef(args);
  const convexRef = useRef(convex);
  const userIdRef = useRef(userId);
  const upsertRef = useRef(upsertDraft);
  const removeRef = useRef(removeDraft);
  const idleTimerRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const ackTimerRef = useRef<number | null>(null);
  const retryDelayRef = useRef(RETRY_START_MS);
  const inFlightRef = useRef<Promise<void>>(Promise.resolve());
  const failedRef = useRef(false);
  const pendingAckRef = useRef(false);
  const flushRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const flushFailWaitersRef = useRef(new Set<() => void>());
  const hadPersistableRef = useRef(false);
  const lastSeenSignatureRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const attemptRef = useRef(0);

  const getSaveAttempt = useCallback(() => attemptRef.current, []);
  const hasUnsavedDraft = useCallback(
    () => dirtyRef.current || failedRef.current,
    [],
  );

  useLayoutEffect(() => {
    argsRef.current = args;
    convexRef.current = convex;
    userIdRef.current = userId;
    upsertRef.current = upsertDraft;
    removeRef.current = removeDraft;
  }, [args, convex, userId, upsertDraft, removeDraft]);

  const discardOnUnmount = () => {
    discardedRef.current = true;
    unmountActionRef.current = "discard";
  };

  const keepDraftOnUnmount = () => {
    unmountActionRef.current = "flush";
  };

  const flush = useCallback((): Promise<boolean> => {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        flushFailWaitersRef.current.delete(onFail);
        resolve(ok);
      };
      const onFail = () => finish(false);
      flushFailWaitersRef.current.add(onFail);
      flushRef.current().then(
        () => finish(!failedRef.current),
        () => finish(false),
      );
    });
  }, []);

  useEffect(() => {
    function clearIdle() {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    }

    function clearRetry() {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    }

    function clearAckWait() {
      pendingAckRef.current = false;
      if (ackTimerRef.current !== null) {
        window.clearTimeout(ackTimerRef.current);
        ackTimerRef.current = null;
      }
    }

    function markUnackedFailed() {
      failedRef.current = true;
      setSaveFailed(true);
      const waiters = [...flushFailWaitersRef.current];
      flushFailWaitersRef.current.clear();
      for (const waiter of waiters) waiter();
    }

    function beginAckWait() {
      pendingAckRef.current = true;
      if (!convexRef.current.connectionState().isWebSocketConnected) {
        markUnackedFailed();
      }
      if (ackTimerRef.current !== null) {
        window.clearTimeout(ackTimerRef.current);
      }
      ackTimerRef.current = window.setTimeout(() => {
        if (pendingAckRef.current) markUnackedFailed();
      }, NOTE_DRAFT_ACK_MS);
    }

    function writeLocalSynced(sent: DraftWrite) {
      const owner = userIdRef.current;
      if (!owner) return;
      const existing = readLocalDraft(owner, sent.clientKey);
      writeLocalDraft(owner, {
        clientKey: sent.clientKey,
        noteId: sent.noteId,
        body: sent.body,
        tags: sent.tags,
        verseRef: sent.verseRef,
        updatedAt: existing?.updatedAt ?? Date.now(),
        synced: true,
      });
    }

    function shouldPersist(): boolean {
      const current = argsRef.current;
      if (!current.enabled) return false;
      if (current.savedNote) {
        return editDraftHasChanges(
          {
            body: current.body,
            tags: current.tags,
            verseRef: current.verseRef,
          },
          current.savedNote,
        );
      }
      return shouldPersistNewDraft(current.body);
    }

    function forgetDiscardedDraft(clientKey: string) {
      const owner = userIdRef.current;
      if (owner) markLocalDraftDeleted(owner, clientKey);
      void removeRef.current({ clientKey }).catch(() => undefined);
    }

    async function flushNow(): Promise<void> {
      if (discardedRef.current) return;
      const current = argsRef.current;
      if (!current.enabled) return;
      const persist = shouldPersist();
      const keepOnLeave = shouldKeepDraftOnLeave(current.body);
      if (!persist || !keepOnLeave) {
        const owner = userIdRef.current;
        if (owner) markLocalDraftDeleted(owner, current.clientKey);
        dirtyRef.current = false;
        if (!hadPersistableRef.current) return;
        try {
          await removeRef.current({ clientKey: current.clientKey });
          failedRef.current = false;
          setSaveFailed(false);
          retryDelayRef.current = RETRY_START_MS;
        } catch {
          failedRef.current = true;
          setSaveFailed(true);
        }
        return;
      }

      if (!dirtyRef.current && !failedRef.current) return;

      const sent: DraftWrite = {
        clientKey: current.clientKey,
        noteId: current.noteId,
        body: current.body,
        tags: [...current.tags],
        verseRef: { ...current.verseRef },
      };
      const sentSig = writeSignature(sent);
      const clientUpdatedAt = Date.now();
      const attempt = ++attemptRef.current;

      beginAckWait();
      try {
        await upsertRef.current({
          clientKey: sent.clientKey,
          ...(sent.noteId ? { noteId: sent.noteId } : {}),
          body: sent.body,
          tags: sent.tags,
          verseRef: {
            book: sent.verseRef.book,
            chapter: sent.verseRef.chapter,
            startVerse: sent.verseRef.startVerse,
            endVerse: sent.verseRef.endVerse,
            ...(sent.verseRef.scope === "chapter"
              ? { scope: "chapter" as const }
              : {}),
          },
          clientUpdatedAt,
        });
        clearAckWait();
        if (discardedRef.current) {
          forgetDiscardedDraft(sent.clientKey);
          return;
        }
        if (
          writeSignature({
            clientKey: argsRef.current.clientKey,
            noteId: argsRef.current.noteId,
            body: argsRef.current.body,
            tags: argsRef.current.tags,
            verseRef: argsRef.current.verseRef,
          }) !== sentSig
        ) {
          dirtyRef.current = true;
          void enqueueFlush();
          return;
        }
        dirtyRef.current = false;
        writeLocalSynced(sent);
        failedRef.current = false;
        setSaveFailed(false);
        retryDelayRef.current = RETRY_START_MS;
        argsRef.current.onDraftSaveSuccess?.(attempt);
      } catch {
        clearAckWait();
        if (discardedRef.current) {
          forgetDiscardedDraft(sent.clientKey);
          return;
        }
        failedRef.current = true;
        setSaveFailed(true);
        clearRetry();
        const delay = retryDelayRef.current;
        retryDelayRef.current = Math.min(delay * 2, RETRY_MAX_MS);
        retryTimerRef.current = window.setTimeout(() => {
          void enqueueFlush();
        }, delay);
      }
    }

    function enqueueFlush(): Promise<void> {
      const next = inFlightRef.current.then(flushNow, flushNow);
      inFlightRef.current = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    }

    flushRef.current = enqueueFlush;
    const unregisterFlusher = registerNoteDraftFlusher(() =>
      flushRef.current(),
    );

    function flushIfDirty() {
      if (dirtyRef.current || failedRef.current) void enqueueFlush();
    }

    function onPageHide() {
      flushIfDirty();
    }

    function onVisibility() {
      if (document.visibilityState === "hidden") flushIfDirty();
    }

    function onOnline() {
      if (failedRef.current && !pendingAckRef.current) void enqueueFlush();
    }

    let sawDisconnect = false;
    const unsubscribeConnection = convexRef.current.subscribeToConnectionState(
      (state) => {
        if (!state.isWebSocketConnected) {
          sawDisconnect = true;
          if (pendingAckRef.current) markUnackedFailed();
          return;
        }
        if (!sawDisconnect) return;
        sawDisconnect = false;
        if (failedRef.current && !pendingAckRef.current) void enqueueFlush();
      },
    );

    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      unregisterFlusher();
      clearIdle();
      clearRetry();
      clearAckWait();
      unsubscribeConnection();
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      const key = argsRef.current.clientKey;
      if (unmountActionRef.current === "discard" || takeDiscardOnUnmount(key)) {
        discardedRef.current = true;
        forgetDiscardedDraft(key);
        return;
      }
      flushIfDirty();
    };
  }, []);

  useEffect(() => {
    hadPersistableRef.current = false;
    unmountActionRef.current = "flush";
    discardedRef.current = false;
    lastSeenSignatureRef.current = null;
    dirtyRef.current = false;
  }, [args.clientKey]);

  const persistSignature = [
    args.enabled,
    args.clientKey,
    args.noteId ?? "",
    JSON.stringify(args.body),
    args.tags.join("\0"),
    args.verseRef.book,
    args.verseRef.chapter,
    args.verseRef.startVerse,
    args.verseRef.endVerse,
    args.verseRef.scope ?? "",
  ].join("|");

  useEffect(() => {
    if (!args.enabled) return;

    function shouldPersistLatest(): boolean {
      const current = argsRef.current;
      if (current.savedNote) {
        return editDraftHasChanges(
          {
            body: current.body,
            tags: current.tags,
            verseRef: current.verseRef,
          },
          current.savedNote,
        );
      }
      return shouldPersistNewDraft(current.body);
    }

    const persist = shouldPersistLatest();
    const seen = lastSeenSignatureRef.current;
    if (seen === persistSignature) return;

    const isFirstSeen = seen === null;
    lastSeenSignatureRef.current = persistSignature;

    if (!persist) {
      if (!hadPersistableRef.current) return;
      const owner = userIdRef.current;
      if (owner) markLocalDraftDeleted(owner, args.clientKey);
      dirtyRef.current = true;
    } else {
      hadPersistableRef.current = true;
      const current = argsRef.current;
      const owner = userIdRef.current;
      const local = owner ? readLocalDraft(owner, current.clientKey) : null;
      const currentWrite: DraftWrite = {
        clientKey: current.clientKey,
        noteId: current.noteId,
        body: current.body,
        tags: [...current.tags],
        verseRef: { ...current.verseRef },
      };
      const localDiffers =
        !local ||
        writeSignature({
          clientKey: local.clientKey,
          noteId: local.noteId as DraftWrite["noteId"],
          body: local.body,
          tags: local.tags,
          verseRef: local.verseRef,
        }) !== writeSignature(currentWrite);

      if (isFirstSeen && local && !local.synced && !localDiffers) {
        dirtyRef.current = true;
        void flushRef.current();
        return;
      }
      if (isFirstSeen && !local) return;
      if (isFirstSeen && !localDiffers) return;

      dirtyRef.current = true;
      if (owner) {
        writeLocalDraft(owner, {
          clientKey: currentWrite.clientKey,
          noteId: currentWrite.noteId,
          body: currentWrite.body,
          tags: currentWrite.tags,
          verseRef: currentWrite.verseRef,
          updatedAt: Date.now(),
          synced: false,
        });
      }
    }

    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      void flushRef.current();
    }, NOTE_DRAFT_IDLE_MS);
    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [args.clientKey, args.enabled, persistSignature]);

  return {
    saveFailed,
    getSaveAttempt,
    hasUnsavedDraft,
    discardOnUnmount,
    keepDraftOnUnmount,
    flush,
  };
}
