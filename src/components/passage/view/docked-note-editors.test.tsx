import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { VerseRef } from "@/lib/verse-ref-utils";
import { savedNoteProps, verseRef } from "@/test/note-editor-kit";
import { renderWithProviders } from "@/test/render-with-providers";
import { fakeVerseRowActions } from "@/test/verse-row-actions";

import type { Id } from "../../../../convex/_generated/dataModel";
import { DockedNoteEditors } from "./docked-note-editors";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));
vi.mock(
  "@/components/notes/editor/inline-verse-editor",
  () => import("@/test/inline-verse-editor-mock"),
);

const EDITOR_KEY = "edit:note_1";

/** The saved note "saved" on John 1:1, open for editing at `current`. */
function renderDockedEdit(current: VerseRef) {
  const actions = fakeVerseRowActions();
  renderWithProviders(
    <DockedNoteEditors
      drafts={[]}
      editComposers={[
        {
          noteId: "note_1" as Id<"notes">,
          editorKey: EDITOR_KEY,
          verseRef: current,
          originalVerseRef: verseRef,
          snapshot: { body: "saved", tags: [] },
          savedBaseline: savedNoteProps.savedNote,
        },
      ]}
      retargetingEditorKey={null}
      actions={actions}
    />,
  );
  return actions;
}

describe("DockedNoteEditors saved edit", () => {
  it("closes without asking when nothing changed", async () => {
    const actions = renderDockedEdit(verseRef);
    await userEvent.click(screen.getByText("Cancel"));
    expect(actions.cancelEditor).toHaveBeenCalledWith(EDITOR_KEY);
    expect(actions.notifyEditorDirty).toHaveBeenLastCalledWith(
      EDITOR_KEY,
      false,
    );
  });

  it("asks before dropping a changed verse range", async () => {
    const actions = renderDockedEdit({ ...verseRef, endVerse: 2 });
    await userEvent.click(screen.getByText("Cancel"));
    expect(
      screen.getByRole("heading", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
    expect(actions.cancelEditor).not.toHaveBeenCalled();
    expect(actions.notifyEditorDirty).toHaveBeenLastCalledWith(
      EDITOR_KEY,
      true,
    );
  });
});
