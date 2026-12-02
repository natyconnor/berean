import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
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

const upsertMock = vi.fn();
const removeMock = vi.fn();

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: (reference: unknown) => {
    if (reference === "api.users.getMe") return { id: "user_1" };
    return [];
  },
}));

vi.mock("convex/react", () => ({
  useMutation: (reference: string) => {
    if (reference === "api.noteDrafts.upsert") return upsertMock;
    if (reference === "api.noteDrafts.remove") return removeMock;
    return vi.fn();
  },
  useConvex: () => ({
    connectionState: () => ({ isWebSocketConnected: true }),
    subscribeToConnectionState: () => () => undefined,
  }),
}));

vi.mock("../../../convex/_generated/api", () => ({
  api: {
    tags: { listCatalog: "tags.listCatalog" },
    userSettings: {
      getTutorialStatus: "api.userSettings.getTutorialStatus",
    },
    noteDrafts: {
      upsert: "api.noteDrafts.upsert",
      remove: "api.noteDrafts.remove",
    },
    users: {
      getMe: "api.users.getMe",
    },
  },
}));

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

describe("NoteEditor autosave", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    removeMock.mockReset();
    upsertMock.mockResolvedValue("draft_1");
    removeMock.mockResolvedValue(null);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the network error line after a failed save and keeps it while typing", async () => {
    upsertMock.mockRejectedValue(new Error("server exploded"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider>
        <NoteEditor
          verseRef={verseRef}
          onSave={vi.fn()}
          onCancel={vi.fn()}
          autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        />
      </TooltipProvider>,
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
    render(
      <TooltipProvider>
        <NoteEditor
          verseRef={verseRef}
          onSave={onSave}
          onCancel={vi.fn()}
          autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        />
      </TooltipProvider>,
    );

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(upsertMock).toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        segments: [expect.objectContaining({ text: "hello" })],
      }),
      [],
    );
    expect(screen.getByRole("button", { name: "Done" })).toHaveTextContent(
      "Done",
    );
  });

  it("Done on an edit draft flushes then updates that note", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider>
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
        />
      </TooltipProvider>,
    );

    await user.type(screen.getByLabelText("Note"), " more");
    await user.click(screen.getByRole("button", { name: "Done" }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalled();
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ noteId: "note_1" }),
    );
  });

  it("Cmd+Enter commits the draft the same way Done does", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider>
        <NoteEditor
          verseRef={verseRef}
          onSave={onSave}
          onCancel={vi.fn()}
          autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        />
      </TooltipProvider>,
    );

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.type(note, "{Meta>}{Enter}{/Meta}");

    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalled();
  });

  it("Done while offline commits the text typed after the click, not the click-time body", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider>
        <NoteEditor
          verseRef={verseRef}
          onSave={onSave}
          onCancel={vi.fn()}
          autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        />
      </TooltipProvider>,
    );

    await user.type(screen.getByLabelText("Note"), "Offline base");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTE_DRAFT_IDLE_MS);
    });
    expect(upsertMock).toHaveBeenCalledOnce();

    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.type(screen.getByLabelText("Note"), " AFTERDONE-LATER");

    upsertMock.mockResolvedValue("draft_2");
    await act(async () => {
      resolveUpsert?.("draft_1");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        segments: [
          expect.objectContaining({ text: "Offline base AFTERDONE-LATER" }),
        ],
      }),
      [],
    );
    expect(screen.getByLabelText("Note")).toHaveValue(
      "Offline base AFTERDONE-LATER",
    );
  });

  it("Done while saves are failing keeps the editor open with the same error line", async () => {
    upsertMock.mockRejectedValue(new Error("offline"));
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <TooltipProvider>
        <NoteEditor
          verseRef={verseRef}
          onSave={onSave}
          onCancel={vi.fn()}
          autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        />
      </TooltipProvider>,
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
    render(
      <TooltipProvider>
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
        />
      </TooltipProvider>,
    );
    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it("is not dirty when a saved note opens with no draft", () => {
    const onDirtyChange = vi.fn();
    render(
      <TooltipProvider>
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
        />
      </TooltipProvider>,
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });
});
