import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NoteWithRef } from "@/components/notes/model/note-model";
import { convexMock } from "@/test/convex-mock";
import { signedInUser } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { VerseNotes } from "./verse-notes";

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

const baseNote: NoteWithRef = {
  noteId: "note-1" as Id<"notes">,
  content: "A short sample note",
  tags: ["tag-a"],
  verseRef: {
    book: "John",
    chapter: 1,
    startVerse: 1,
    endVerse: 1,
  },
  createdAt: 1,
};

beforeEach(() => {
  convexMock.query(api.users.getMe).mockReturnValue(signedInUser());
  convexMock.query(api.tags.listCatalog).mockReturnValue([]);
});

describe("VerseNotes", () => {
  it("opens a collapsed single note from keyboard interaction", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    renderWithProviders(
      <VerseNotes
        notes={[baseNote]}
        isOpen={false}
        onOpen={onOpen}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onAddNote={vi.fn()}
      />,
    );

    await user.tab();
    await user.keyboard("{Enter}");

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("opens a collapsed stack of notes from keyboard interaction", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();

    renderWithProviders(
      <VerseNotes
        notes={[
          baseNote,
          {
            ...baseNote,
            noteId: "note-2" as Id<"notes">,
            content: "Another note",
            tags: ["tag-b"],
            createdAt: 2,
          },
        ]}
        isOpen={false}
        onOpen={onOpen}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onAddNote={vi.fn()}
      />,
    );

    await user.tab();
    await user.keyboard(" ");

    expect(
      screen.getByRole("button", { name: /2 notes/i }),
    ).toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("keeps a static badge while editing a saved note without overlay wiring", () => {
    renderWithProviders(
      <VerseNotes
        notes={[baseNote]}
        isOpen
        editingNoteIds={new Set([baseNote.noteId])}
        onSaveEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onOpen={vi.fn()}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onAddNote={vi.fn()}
      />,
    );

    expect(screen.getByText("John 1:1")).toBeInTheDocument();
    expect(document.querySelector("[data-verse-range-chip]")).toBeNull();
    expect(document.querySelector("[data-verse-nudge]")).toBeNull();
  });

  it("shows the range overlay while editing a saved note", async () => {
    const user = userEvent.setup();
    const onRetargetVerse = vi.fn();

    renderWithProviders(
      <VerseNotes
        notes={[baseNote]}
        isOpen
        editingNoteIds={new Set([baseNote.noteId])}
        onSaveEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onRetargetVerse={onRetargetVerse}
        savedEditOverrides={
          new Map([
            [
              baseNote.noteId,
              { verseRef: baseNote.verseRef, rangeDirty: false },
            ],
          ])
        }
        onOpen={vi.fn()}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onAddNote={vi.fn()}
      />,
    );

    const chip = document.querySelector("[data-verse-range-chip]");
    expect(chip).not.toBeNull();
    await user.hover(chip!);
    const grow = document.querySelector(
      '[data-verse-nudge="end:grow"]',
    ) as HTMLButtonElement;
    await user.click(grow);

    expect(onRetargetVerse).toHaveBeenCalledWith(
      baseNote.noteId,
      { ...baseNote.verseRef, endVerse: 2 },
      expect.objectContaining({ body: "A short sample note" }),
    );
  });

  it("labels the Edit pencil as Edit draft when that note has an edit draft", () => {
    renderWithProviders(
      <VerseNotes
        notes={[baseNote]}
        isOpen
        editDraftNoteIds={new Set([baseNote.noteId])}
        onOpen={vi.fn()}
        onClose={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onAddNote={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Edit draft" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Edit note" }),
    ).not.toBeInTheDocument();
  });
});
