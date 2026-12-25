import { useEffect, useLayoutEffect, useState } from "react";
import { useConvex, useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { api } from "../../convex/_generated/api";
import {
  NoteDraftSaver,
  openNoteSignature,
  type NoteDraftBackend,
  type OpenNote,
} from "@/lib/note-draft-saver";

/**
 * Autosaves the draft in an open note editor. When and how it saves is in
 * `NoteDraftSaver`; this only tells it what the editor holds and when the
 * editor opens, changes and closes.
 */
export function useNoteDraftAutosave(note: OpenNote): {
  saveFailed: boolean;
  hasUnsavedDraft: () => boolean;
  discardOnUnmount: () => void;
  flush: () => Promise<boolean>;
} {
  const connection = useConvex();
  const me = useQuery(api.users.getMe);
  const upsert = useMutation(api.noteDrafts.upsert);
  const remove = useMutation(api.noteDrafts.remove);
  const backend: NoteDraftBackend = {
    userId: me?.id,
    upsert,
    remove,
    connection,
  };

  const [saveFailed, setSaveFailed] = useState(false);
  const [saver] = useState(
    () => new NoteDraftSaver(note, backend, setSaveFailed),
  );

  // A layout effect, so the effects below and any event see this render.
  useLayoutEffect(() => {
    saver.update(note, backend);
  });
  useEffect(() => saver.start(), [saver]);
  const signature = openNoteSignature(note);
  useEffect(() => {
    saver.noteChanged();
  }, [saver, signature]);

  return {
    saveFailed,
    hasUnsavedDraft: saver.hasUnsavedDraft,
    discardOnUnmount: saver.discardOnClose,
    flush: saver.flush,
  };
}
