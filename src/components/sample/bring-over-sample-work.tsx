import { useMutation } from "convex/react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { devLog, logInteraction } from "@/lib/dev-log";
import {
  editDraftClientKey,
  newDraftClientKey,
  parseNewDraftClientKey,
} from "@/lib/note-draft";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { SAMPLE_CHAPTER } from "../../../shared/sample-chapter";
import {
  clearSampleWork,
  EXAMPLE_TAG,
  readSampleWork,
  visitorWork,
  type SampleDraft,
} from "./sample-work";

/**
 * The draft's key in the account. A new note's key is made from its verse, so
 * the account may already have a draft under the same one: this keeps both.
 */
function accountDraftKey(
  draft: SampleDraft,
  noteId: Id<"notes"> | undefined,
): string {
  if (noteId) return editDraftClientKey(noteId);
  const editorKey =
    parseNewDraftClientKey(draft.clientKey)?.editorKey ?? draft.clientKey;
  return newDraftClientKey(
    draft.verseRef.book,
    draft.verseRef.chapter,
    `sample-${editorKey}`,
  );
}

/**
 * Once signed in, saves what this browser kept from the sample chapter to the
 * account. If that fails the work stays here, and the next load tries again;
 * saving the same work twice changes nothing.
 */
export function BringOverSampleWork() {
  const bringOverWork = useMutation(api.sampleChapter.bringOverWork);
  const saveDraft = useMutation(api.noteDrafts.upsert);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const work = visitorWork(readSampleWork());
    if (!work) return;

    const bringOver = async () => {
      const { book, chapter } = SAMPLE_CHAPTER;
      const noteIds = await bringOverWork({
        notes: work.notes.map(({ body, tags, verseRef }) => ({
          body,
          tags,
          verseRef,
        })),
        highlights: work.highlights.map(
          ({ verse, startOffset, endOffset, color }) => ({
            book,
            chapter,
            verse,
            startOffset,
            endOffset,
            color,
          }),
        ),
        hearts: work.hearts.map(({ startVerse, endVerse }) => ({
          book,
          chapter,
          startVerse,
          endVerse,
        })),
        timeZone: getViewerTimeZone(),
      });
      for (const draft of work.drafts) {
        const noteIndex = work.notes.findIndex(
          (note) => note.id === draft.noteId,
        );
        const noteId = noteIds[noteIndex];
        await saveDraft({
          clientKey: accountDraftKey(draft, noteId),
          ...(noteId ? { noteId } : {}),
          body: draft.body,
          // An unfinished edit of our example still has its tag.
          tags: draft.tags.filter((tag) => tag !== EXAMPLE_TAG),
          verseRef: draft.verseRef,
          clientUpdatedAt: draft.updatedAt,
        });
      }
      clearSampleWork();
    };

    bringOver().then(
      () => {
        logInteraction("sample", "work-brought-over", {
          notes: work.notes.length,
          drafts: work.drafts.length,
          highlights: work.highlights.length,
          hearts: work.hearts.length,
        });
        toast.success(
          `What you wrote in the sample is now in ${SAMPLE_CHAPTER.label}.`,
        );
      },
      (error: unknown) => {
        devLog.warn("sample", "bringing over sample work failed", error);
        toast.error(
          "Couldn’t move what you wrote in the sample into your account. It’s still saved in this browser, and Berean will try again the next time you open it.",
        );
      },
    );
  }, [bringOverWork, saveDraft]);

  return null;
}
