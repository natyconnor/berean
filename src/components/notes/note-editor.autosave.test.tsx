import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import { NOTE_DRAFT_IDLE_MS, NOTE_DRAFT_SAVE_ERROR } from "@/lib/note-draft";
import {
  renderEditor,
  savedNoteProps,
  upsertDraft,
} from "@/test/note-editor-kit";
import type { Id } from "../../../convex/_generated/dataModel";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));

vi.mock(
  "@/components/notes/editor/inline-verse-editor",
  () => import("@/test/inline-verse-editor-mock"),
);

describe("NoteEditor autosave", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the network error line after a failed save and keeps it while typing", async () => {
    upsertDraft.mockRejectedValue(new Error("server exploded"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderEditor();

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
    renderEditor({ onSave });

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
    renderEditor({
      ...savedNoteProps,
      draftNoteId: "note_1" as Id<"notes">,
      onSave,
    });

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
    renderEditor({ onSave });

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.type(note, "{Meta>}{Enter}{/Meta}");

    await act(async () => {
      await Promise.resolve();
    });
    expect(onSave).toHaveBeenCalled();
  });

  it("Done while saves are failing keeps the editor open with the same error line", async () => {
    upsertDraft.mockRejectedValue(new Error("offline"));
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderEditor({ onSave });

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
    renderEditor({
      ...savedNoteProps,
      initialBody: createPlainTextNoteBody("saved EDAR"),
      initialContent: "saved EDAR",
      autosaveKey: undefined,
      onDirtyChange,
    });
    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it("is not dirty when a saved note opens with no draft", () => {
    const onDirtyChange = vi.fn();
    renderEditor({ ...savedNoteProps, autosaveKey: undefined, onDirtyChange });
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("reports when that changes, not on every key", async () => {
    const reports: boolean[] = [];
    const user = userEvent.setup();
    renderEditor({ onDirtyChange: (isDirty) => reports.push(isDirty) });

    await user.type(screen.getByLabelText("Note"), "hello");
    expect(reports).toEqual([false, true]);

    await user.clear(screen.getByLabelText("Note"));
    expect(reports).toEqual([false, true, false]);
  });
});
