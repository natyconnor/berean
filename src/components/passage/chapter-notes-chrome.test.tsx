import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Id } from "../../../convex/_generated/dataModel";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import { editDraftClientKey } from "@/lib/note-draft";
import { ChapterNotesChrome } from "./chapter-notes-chrome";
import type { ChapterNotesPanelState } from "./hooks/use-chapter-notes-panel";

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: () => [],
}));

vi.mock("convex/react", () => ({
  useAction: () => vi.fn(),
  useMutation: () => vi.fn().mockResolvedValue(null),
  useConvex: () => ({
    connectionState: () => ({ isWebSocketConnected: true }),
    subscribeToConnectionState: () => () => undefined,
  }),
}));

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
    setDirty: vi.fn(),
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

function renderChrome(
  overrides: Partial<ChapterNotesPanelState> = {},
  viewMode: ComponentProps<typeof ChapterNotesChrome>["viewMode"] = "compose",
) {
  return render(
    <TooltipProvider>
      <ChapterNotesChrome panel={panel(overrides)} viewMode={viewMode} />
    </TooltipProvider>,
  );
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

  it("keeps the saved card text when an edit draft is waiting", () => {
    renderChrome(
      {
        chapterDrafts: [
          {
            clientKey: editDraftClientKey("note-ch"),
            noteId: "note-ch",
            body: createPlainTextNoteBody("only in the editor"),
            content: "only in the editor",
            tags: [],
            verseRef: chapterNote.verseRef,
            updatedAt: 4,
          },
        ],
      },
      "read",
    );

    expect(screen.getByText("saved chapter note")).toBeInTheDocument();
    expect(screen.queryByText("only in the editor")).not.toBeInTheDocument();
  });
});
