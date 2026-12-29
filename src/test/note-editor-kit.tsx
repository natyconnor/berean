import type { ComponentProps } from "react";
import { beforeEach, vi } from "vitest";

import { NoteEditor } from "@/components/notes/note-editor";
import { newDraftClientKey } from "@/lib/note-draft";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import { convexMock } from "@/test/convex-mock";
import { signedInUser, tutorialStatus } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

/*
 * What the note editor suites share: a note on John 1:1, new or already saved,
 * and the draft functions it calls. Importing it also signs the viewer in for
 * every test in the file. Mocks stay in each test file.
 */

export type DraftId = Id<"noteDrafts">;

export const upsertDraft = convexMock.mutation(api.noteDrafts.upsert);
export const removeDraft = convexMock.mutation(api.noteDrafts.remove);

export const verseRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

/** The editor's props when it opens the saved note "saved". */
export const savedNoteProps = {
  initialBody: createPlainTextNoteBody("saved"),
  initialContent: "saved",
  dirtyAsNewDraft: false,
  savedNote: {
    body: createPlainTextNoteBody("saved"),
    content: "saved",
    tags: [],
    verseRef,
  },
  autosaveKey: "edit/note_1",
};

beforeEach(() => {
  convexMock.query(api.users.getMe).mockReturnValue(signedInUser());
  convexMock.query(api.tags.listCatalog).mockReturnValue([]);
  convexMock
    .query(api.userSettings.getTutorialStatus)
    .mockReturnValue(tutorialStatus());
  upsertDraft.mockResolvedValue("draft_1" as DraftId);
  removeDraft.mockResolvedValue(null);
});

/** A new note, unless `props` say otherwise. */
export function renderEditor(
  props: Partial<ComponentProps<typeof NoteEditor>> = {},
) {
  const onSave = props.onSave ?? vi.fn();
  const onCancel = props.onCancel ?? vi.fn();
  const view = renderWithProviders(
    <NoteEditor
      verseRef={verseRef}
      onSave={onSave}
      onCancel={onCancel}
      autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      {...props}
    />,
  );
  return { ...view, onSave, onCancel };
}
