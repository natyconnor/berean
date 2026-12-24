import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoteEditor } from "@/components/notes/note-editor";
import {
  createPlainTextNoteBody,
  type NoteBody,
} from "@/lib/note-inline-content";
import {
  NOTE_DRAFT_IDLE_MS,
  NOTE_DRAFT_SAVE_ERROR,
  newDraftClientKey,
} from "@/lib/note-draft";
import { convexMock } from "@/test/convex-mock";
import { signedInUser, tutorialStatus } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

type DraftId = Id<"noteDrafts">;

const upsertDraft = convexMock.mutation(api.noteDrafts.upsert);

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));

vi.mock("@/components/notes/editor/inline-verse-editor", () => ({
  InlineVerseEditor: ({ onChange }: { onChange: (body: NoteBody) => void }) => (
    <textarea
      aria-label="Note"
      onChange={(event) =>
        onChange({
          version: 1,
          segments: [{ type: "text", text: event.target.value }],
        })
      }
    />
  ),
}));

const verseRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

beforeEach(() => {
  convexMock.query(api.users.getMe).mockReturnValue(signedInUser());
  convexMock.query(api.tags.listCatalog).mockReturnValue([]);
  convexMock
    .query(api.userSettings.getTutorialStatus)
    .mockReturnValue(tutorialStatus());
});

describe("NoteEditor autosave", () => {
  beforeEach(() => {
    upsertDraft.mockResolvedValue("draft_1" as DraftId);
    convexMock.mutation(api.noteDrafts.remove).mockResolvedValue(null);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the network error line after a failed save and keeps it while typing", async () => {
    upsertDraft.mockRejectedValue(new Error("server exploded"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />,
    );

    await user.type(screen.getByLabelText("Note"), "hello");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
    expect(status).not.toHaveTextContent("server exploded");

    await user.type(screen.getByLabelText("Note"), " still");
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
  });

  it("Done on a new draft flushes then creates the note", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        onSave={onSave}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />,
    );

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(upsertDraft).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        segments: [expect.objectContaining({ text: "hello" })],
      }),
      [],
    );
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
  });

  it("Done on an edit draft flushes then updates that note", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        initialBody={createPlainTextNoteBody("saved")}
        initialContent="saved"
        dirtyAsNewDraft={false}
        savedNote={{
          body: createPlainTextNoteBody("saved"),
          content: "saved",
          tags: [],
          verseRef,
        }}
        autosaveKey="edit/note_1"
        draftNoteId={"note_1" as never}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("Note"), " more");
    await user.click(screen.getByRole("button", { name: "Done" }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalled();
    expect(upsertDraft).toHaveBeenCalledWith(
      expect.objectContaining({ noteId: "note_1" }),
    );
  });

  it("Cmd+Enter commits the draft the same way Done does", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        onSave={onSave}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />,
    );

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.type(note, "{Meta>}{Enter}{/Meta}");

    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalled();
  });

  it("Done clicked offline stays a draft on reconnect", async () => {
    let resolveUpsert: ((id: DraftId) => void) | undefined;
    upsertDraft.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    convexMock.setConnected(false);
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        onSave={onSave}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />,
    );

    await user.type(screen.getByLabelText("Note"), "Offline base");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();

    await user.type(screen.getByLabelText("Note"), " AFTERDONE-LATER");

    upsertDraft.mockResolvedValue("draft_2" as DraftId);
    await act(async () => {
      resolveUpsert?.("draft_1" as DraftId);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Note")).toHaveValue(
      "Offline base AFTERDONE-LATER",
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  });

  it("Done while saves are failing keeps the editor open with the same error line", async () => {
    upsertDraft.mockRejectedValue(new Error("offline"));
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        onSave={onSave}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />,
    );

    await user.type(screen.getByLabelText("Note"), "hello");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);

    await user.click(screen.getByRole("button", { name: "Done" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
    expect(screen.queryByText(/couldn't save.*again/i)).toBeNull();
  });
});

describe("NoteEditor dirty tracking", () => {
  it("treats a restored edit draft as dirty when it differs from the saved note", () => {
    const onDirtyChange = vi.fn();
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        initialBody={createPlainTextNoteBody("saved EDAR")}
        initialContent="saved EDAR"
        dirtyAsNewDraft={false}
        savedNote={{
          body: createPlainTextNoteBody("saved"),
          content: "saved",
          tags: [],
          verseRef,
        }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it("is not dirty when a saved note opens with no draft", () => {
    const onDirtyChange = vi.fn();
    renderWithProviders(
      <NoteEditor
        verseRef={verseRef}
        initialBody={createPlainTextNoteBody("saved")}
        initialContent="saved"
        dirtyAsNewDraft={false}
        savedNote={{
          body: createPlainTextNoteBody("saved"),
          content: "saved",
          tags: [],
          verseRef,
        }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});
