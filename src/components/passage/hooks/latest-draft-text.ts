import {
  editDraftClientKey,
  snapshotFromDraft,
  type PersistableDraft,
} from "@/lib/note-draft";
import type { EditorSlot } from "./passage-note-editors";

/**
 * The open editors, each holding the text its saved draft has now. An editor
 * reads its text only when it mounts, and it mounts again when its verse joins
 * or leaves an open passage block, so it must not start from the text it was
 * first opened with.
 */
export function withLatestDraftText(
  editors: ReadonlyMap<string, EditorSlot>,
  drafts: readonly PersistableDraft[] | undefined,
): ReadonlyMap<string, EditorSlot> {
  if (!drafts || drafts.length === 0 || editors.size === 0) return editors;
  const draftByKey = new Map(drafts.map((draft) => [draft.clientKey, draft]));
  const next = new Map<string, EditorSlot>();
  for (const [key, slot] of editors) {
    const clientKey =
      slot.kind === "edit"
        ? editDraftClientKey(slot.noteId)
        : slot.draftClientKey;
    const draft =
      clientKey === undefined ? undefined : draftByKey.get(clientKey);
    next.set(
      key,
      draft ? { ...slot, snapshot: snapshotFromDraft(draft) } : slot,
    );
  }
  return next;
}
