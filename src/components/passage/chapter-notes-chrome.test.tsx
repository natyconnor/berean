import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import { editDraftClientKey } from "@/lib/note-draft";
import { convexMock, LOADING } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import { ChapterNotesChrome } from "./chapter-notes-chrome";
import type { ChapterNotesPanelState } from "./hooks/use-chapter-notes-panel";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));

vi.mock("@/components/notes/editor/inline-verse-editor", () => ({
  InlineVerseEditor: () => <textarea aria-label="Note" />,
}));

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

const chapterNote: NoteWithRef = {
  noteId: "note-ch" as Id<"notes">,
  content: "saved chapter note",
  tags: [],
  verseRef: {
    book: "John",
    chapter: 3,
    startVerse: 1,
    endVerse: 1,
    scope: "chapter",
  },
  createdAt: 1,
};

function panel(
  overrides: Partial<ChapterNotesPanelState> = {},
): ChapterNotesPanelState {
  return {
    chapterRef: chapterNote.verseRef,
    notes: [chapterNote],
    overlayOpen: true,
    open: true,
    drafting: false,
    newDraftClientKey: "new/John/3/chapter",
    newDraftSnapshot: undefined,
    newDraftAutoFocus: true,
    chapterDrafts: [],
    hasChapterDraft: false,
    editingId: null,
    dirty: false,
    setNewDraftDirty: vi.fn(),
    setEditDirty: vi.fn(),
    failedDeleteId: null,
    openPanel: vi.fn(),
    closePanel: vi.fn(),
    startDraft: vi.fn(),
    cancelDraft: vi.fn(),
    saveDraft: vi.fn(),
    startEdit: vi.fn(),
    cancelEdit: vi.fn(),
    saveEdit: vi.fn(),
    deleteNote: vi.fn(),
    handleHeaderToggle: vi.fn(),
    ...overrides,
  };
}

function renderChrome(overrides: Partial<ChapterNotesPanelState> = {}) {
  return renderWithProviders(<ChapterNotesChrome panel={panel(overrides)} />);
}

describe("ChapterNotesChrome", () => {
  it("labels the Edit pencil as Edit draft when that chapter note has an edit draft", () => {
    renderChrome({
      chapterDrafts: [
        {
          clientKey: editDraftClientKey("note-ch"),
          noteId: "note-ch",
          body: createPlainTextNoteBody("newer draft"),
          content: "newer draft",
          tags: [],
          verseRef: chapterNote.verseRef,
          updatedAt: 4,
        },
      ],
      hasChapterDraft: true,
    });

    expect(
      screen.getByRole("button", { name: "Edit draft" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit note" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("saved chapter note")).toBeInTheDocument();
  });

  it("says so on the card when a delete fails", () => {
    renderChrome({ failedDeleteId: chapterNote.noteId });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Couldn't delete this note. Please try again.",
    );
  });

  it("keeps the new note's unsaved flag apart from an edit's", () => {
    convexMock.query(api.tags.listCatalog).mockReturnValue([]);
    convexMock.query(api.users.getMe).mockReturnValue(LOADING);
    const setNewDraftDirty = vi.fn();
    const setEditDirty = vi.fn();
    renderChrome({
      drafting: true,
      newDraftSnapshot: {
        body: "typed",
        noteBody: createPlainTextNoteBody("typed"),
        tags: [],
      },
      editingId: chapterNote.noteId,
      setNewDraftDirty,
      setEditDirty,
    });

    expect(setNewDraftDirty).toHaveBeenLastCalledWith(true);
    expect(setEditDirty).toHaveBeenLastCalledWith(false);
  });
});
