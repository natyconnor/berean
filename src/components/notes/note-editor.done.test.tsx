import { useState, type ComponentProps } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NoteEditor } from "@/components/notes/note-editor";
import {
  createPlainTextNoteBody,
  type NoteBody,
} from "@/lib/note-inline-content";
import { formatCommandOrControlShortcut } from "@/lib/keyboard-shortcuts";
import {
  NOTE_DRAFT_IDLE_MS,
  NOTE_DRAFT_SAVE_ERROR,
  newDraftClientKey,
} from "@/lib/note-draft";

const upsertMock = vi.fn();
const removeMock = vi.fn();
const connection = { isWebSocketConnected: true };
const connectionListeners = new Set<
  (state: { isWebSocketConnected: boolean }) => void
>();

function reconnect() {
  connection.isWebSocketConnected = true;
  setNavigatorOnline(true);
  window.dispatchEvent(new Event("online"));
  for (const callback of connectionListeners) {
    callback({ isWebSocketConnected: true });
  }
}

function setNavigatorOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    enumerable: true,
    get: () => value,
  });
}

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
    connectionState: () => connection,
    subscribeToConnectionState: (
      callback: (state: { isWebSocketConnected: boolean }) => void,
    ) => {
      connectionListeners.add(callback);
      return () => {
        connectionListeners.delete(callback);
      };
    },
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

function renderEditor(props: Partial<ComponentProps<typeof NoteEditor>> = {}) {
  const onSave = props.onSave ?? vi.fn();
  const onCancel = props.onCancel ?? vi.fn();
  const view = render(
    <TooltipProvider delayDuration={0}>
      <NoteEditor
        verseRef={verseRef}
        onSave={onSave}
        onCancel={onCancel}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
        {...props}
      />
    </TooltipProvider>,
  );
  return { ...view, onSave, onCancel };
}

beforeEach(() => {
  connectionListeners.clear();
});

describe("NoteEditor Done footer", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    removeMock.mockReset();
    upsertMock.mockResolvedValue("draft_1");
    removeMock.mockResolvedValue(null);
    connection.isWebSocketConnected = true;
    setNavigatorOnline(true);
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("labels the idle button Done", () => {
    renderEditor();
    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toHaveTextContent("Done");
    expect(done).toBeDisabled();
    expect(screen.getByText("to finish")).toBeInTheDocument();
    expect(screen.queryByText("to save")).toBeNull();
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
  });

  it("shows Type a note first when Done is disabled", async () => {
    const user = userEvent.setup();
    renderEditor();
    const done = screen.getByRole("button", { name: "Done" });
    await user.hover(done);
    expect(
      await screen.findByRole("tooltip", { name: "Type a note first" }),
    ).toBeInTheDocument();

    await user.unhover(done);
    await user.keyboard("{Tab}");
    done.parentElement?.focus();
    expect(
      await screen.findByRole("tooltip", { name: "Type a note first" }),
    ).toBeInTheDocument();
  });

  it("shows Done (shortcut) once there is text", async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(screen.getByLabelText("Note"), "hello");
    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toBeEnabled();
    await user.hover(done);
    expect(
      await screen.findByRole("tooltip", {
        name: `Done (${formatCommandOrControlShortcut("Enter")})`,
      }),
    ).toBeInTheDocument();
  });
});

function deferredSave() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const onSave = vi.fn(() => promise);
  return { onSave, resolve, reject };
}

function renderClosableEditor(onSave: () => Promise<void>) {
  function Host() {
    const [open, setOpen] = useState(true);
    if (!open) return <p>Note saved</p>;
    return (
      <NoteEditor
        verseRef={verseRef}
        onSave={async () => {
          await onSave();
          setOpen(false);
        }}
        onCancel={vi.fn()}
        autosaveKey={newDraftClientKey("John", 1, "new:1:1")}
      />
    );
  }
  return render(
    <TooltipProvider delayDuration={0}>
      <Host />
    </TooltipProvider>,
  );
}

describe("NoteEditor Done while saving", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    removeMock.mockReset();
    upsertMock.mockResolvedValue("draft_1");
    removeMock.mockResolvedValue(null);
    connection.isWebSocketConnected = true;
    setNavigatorOnline(true);
  });

  afterEach(() => {
    window.localStorage.clear();
    setNavigatorOnline(true);
  });

  it("disables Done as Saving… while the save is in flight, then closes on success", async () => {
    const { onSave, resolve } = deferredSave();
    const user = userEvent.setup();
    renderClosableEditor(onSave);

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));

    const saving = await screen.findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());

    resolve();
    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).toBeNull();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("restores Done and shows the error when the save fails", async () => {
    const { onSave, reject } = deferredSave();
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(
      await screen.findByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());

    reject(new Error("offline"));
    const done = await screen.findByRole("button", { name: "Done" });
    expect(done).toBeEnabled();
    expect(done).toHaveTextContent("Done");
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
  });

  it("does not save twice when ⌘Enter is pressed while saving", async () => {
    const { onSave, resolve } = deferredSave();
    const user = userEvent.setup();
    renderEditor({ onSave });

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(
      await screen.findByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());

    await user.type(note, "{Meta>}{Enter}{/Meta}");
    expect(onSave).toHaveBeenCalledOnce();

    resolve();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    });
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("keeps Saving… after onSave resolves while the editor is still open, and ignores a second finish", async () => {
    const { onSave, resolve } = deferredSave();
    const user = userEvent.setup();
    renderEditor({ onSave });

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(
      await screen.findByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());

    resolve();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    });
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Saving…" }));
    await user.type(note, "{Meta>}{Enter}{/Meta}");
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("offline Done shows Couldn't save and an enabled Done", async () => {
    upsertMock.mockImplementation(() => new Promise(() => undefined));
    connection.isWebSocketConnected = false;
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    const done = await screen.findByRole("button", { name: "Done" });
    expect(done).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a second offline Done stays a draft with the same error", async () => {
    upsertMock.mockImplementation(() => new Promise(() => undefined));
    connection.isWebSocketConnected = false;
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    const done = await screen.findByRole("button", { name: "Done" });
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    await user.click(done);
    await user.type(note, "{Meta>}{Enter}{/Meta}");

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(note).toHaveValue("hello");
  });

  async function failOfflineDoneThenRecoverDraftSave(
    props: Partial<ComponentProps<typeof NoteEditor>> = {},
    goOffline: () => void = () => {
      connection.isWebSocketConnected = false;
    },
  ) {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    goOffline();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave, ...props });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(onSave).not.toHaveBeenCalled();

    reconnect();
    resolveUpsert?.("draft_1");

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });
    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toBeEnabled();
    expect(done).toHaveTextContent("Done");
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  }

  it("clears Couldn't save after reconnect when a new-note draft save succeeds", async () => {
    await failOfflineDoneThenRecoverDraftSave();
  });

  it("clears Couldn't save after reconnect when a new-note draft save succeeds from browser offline", async () => {
    await failOfflineDoneThenRecoverDraftSave({}, () => {
      setNavigatorOnline(false);
    });
  });

  it("clears Couldn't save after reconnect when an edit draft save succeeds", async () => {
    await failOfflineDoneThenRecoverDraftSave({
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
    });
  });

  it("clears Couldn't save after reconnect when an edit draft save succeeds from browser offline", async () => {
    await failOfflineDoneThenRecoverDraftSave(
      {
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
      },
      () => {
        setNavigatorOnline(false);
      },
    );
  });

  it("does not clear Couldn't save while still offline even if the draft is already saved", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });

    connection.isWebSocketConnected = false;
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("does not clear Couldn't save when the draft save fails after reconnect", async () => {
    let rejectUpsert: ((reason?: unknown) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((_resolve, reject) => {
          rejectUpsert = reject;
        }),
    );
    connection.isWebSocketConnected = false;
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    reconnect();
    rejectUpsert?.(new Error("offline"));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("status")).toHaveTextContent(NOTE_DRAFT_SAVE_ERROR);
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("reconnect after a failed Done does not finish or close", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    connection.isWebSocketConnected = false;
    const { onSave } = deferredSave();
    const user = userEvent.setup();
    renderClosableEditor(onSave);

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    resolveUpsert?.("draft_1");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.queryByText("Note saved")).toBeNull();
  });

  it("Done after reconnect finishes once and closes", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    connection.isWebSocketConnected = false;
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderClosableEditor(onSave);

    await user.type(screen.getByLabelText("Note"), "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    resolveUpsert?.("draft_1");
    await waitFor(() => expect(onSave).not.toHaveBeenCalled());

    connection.isWebSocketConnected = true;
    upsertMock.mockResolvedValue("draft_2");
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByText("Note saved")).toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).toBeNull();
    expect(onSave).toHaveBeenCalledOnce();
  });

  it("clears Couldn't save on reconnect when the draft is already synced", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });
    const upsertsAfterSync = upsertMock.mock.calls.length;

    connection.isWebSocketConnected = false;
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(onSave).not.toHaveBeenCalled();
    expect(upsertMock).toHaveBeenCalledTimes(upsertsAfterSync);

    reconnect();

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });
    const done = screen.getByRole("button", { name: "Done" });
    expect(done).toBeEnabled();
    expect(done).toHaveTextContent("Done");
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(onSave).not.toHaveBeenCalled();
    expect(upsertMock).toHaveBeenCalledTimes(upsertsAfterSync);
    expect(removeMock).not.toHaveBeenCalled();
  });

  it("Done after a synced draft then a closed socket shows the error and does not finish", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });

    connection.isWebSocketConnected = false;
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Done after a synced draft then browser offline shows the error and does not finish", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderEditor({ onSave });

    await user.type(screen.getByLabelText("Note"), "hello");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled(), {
      timeout: NOTE_DRAFT_IDLE_MS + 2000,
    });

    setNavigatorOnline(false);
    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("a second browser-offline Done does not finish on reconnect", async () => {
    let resolveUpsert: ((id: string) => void) | undefined;
    upsertMock.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveUpsert = resolve;
        }),
    );
    setNavigatorOnline(false);
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderClosableEditor(onSave);

    const note = screen.getByLabelText("Note");
    await user.type(note, "hello");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      NOTE_DRAFT_SAVE_ERROR,
    );

    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.type(note, "{Meta>}{Enter}{/Meta}");
    expect(onSave).not.toHaveBeenCalled();

    setNavigatorOnline(true);
    connection.isWebSocketConnected = true;
    resolveUpsert?.("draft_1");
    await waitFor(() => expect(upsertMock).toHaveBeenCalled());
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Note")).toHaveValue("hello");
    expect(screen.queryByText("Note saved")).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  });
});

describe("NoteEditor Cancel and X confirm", () => {
  beforeEach(() => {
    upsertMock.mockReset();
    removeMock.mockReset();
    upsertMock.mockResolvedValue("draft_1");
    removeMock.mockResolvedValue(null);
    connection.isWebSocketConnected = true;
    setNavigatorOnline(true);
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("asks Delete this draft? on Cancel, and Keep editing leaves the text", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor();
    await user.type(screen.getByLabelText("Note"), "keep me");
    await user.click(screen.getByText("Cancel"));

    expect(
      screen.getByRole("heading", { name: "Delete this draft?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Keep editing" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(
      screen.queryByRole("heading", { name: "Delete this draft?" }),
    ).toBeNull();
    expect(screen.getByLabelText("Note")).toHaveValue("keep me");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("Delete closes the editor", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor();
    await user.type(screen.getByLabelText("Note"), "gone");
    await user.click(screen.getByText("Cancel"));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("the X uses the same Delete this draft? dialog", async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.type(screen.getByLabelText("Note"), "from x");
    const iconCancel = screen
      .getAllByRole("button", { name: "Cancel" })
      .find((button) => button.getAttribute("aria-label") === "Cancel");
    expect(iconCancel).toBeDefined();
    await user.click(iconCancel!);
    expect(
      screen.getByRole("heading", { name: "Delete this draft?" }),
    ).toBeInTheDocument();
  });

  it("asks Discard your changes? when cancelling an edit", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor({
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
    });
    await user.type(screen.getByLabelText("Note"), " changed");
    await user.click(screen.getByText("Cancel"));

    expect(
      screen.getByRole("heading", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("heading", { name: "Discard your changes?" }),
    ).toBeNull();
    expect(screen.getByLabelText("Note")).toBeInTheDocument();
  });

  it("asks to discard a restored edit draft that differs from the saved note", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor({
      initialBody: createPlainTextNoteBody("saved EDAR"),
      initialContent: "saved EDAR",
      dirtyAsNewDraft: false,
      savedNote: {
        body: createPlainTextNoteBody("saved"),
        content: "saved",
        tags: [],
        verseRef,
      },
      autosaveKey: "edit/note_1",
    });
    await user.click(screen.getByText("Cancel"));
    expect(
      screen.getByRole("heading", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("closes tags-only and empty drafts with no question", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor({
      initialTags: ["grace"],
    });
    await user.click(screen.getByText("Cancel"));
    expect(
      screen.queryByRole("heading", { name: "Delete this draft?" }),
    ).toBeNull();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("returns the caret to the editor after Keep editing or Esc", async () => {
    const user = userEvent.setup();
    renderEditor();
    const note = screen.getByLabelText("Note");
    await user.type(note, "Hotkey probe");
    await user.click(screen.getByText("Cancel"));
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(document.activeElement).toBe(note);
    await user.keyboard("h");
    expect(note).toHaveValue("Hotkey probeh");

    await user.click(screen.getByText("Cancel"));
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(note);
    await user.keyboard("f");
    expect(note).toHaveValue("Hotkey probehf");
  });

  it("Esc on the dialog keeps editing", async () => {
    const user = userEvent.setup();
    const { onCancel } = renderEditor();
    await user.type(screen.getByLabelText("Note"), "stay");
    await user.click(screen.getByText("Cancel"));

    const seenOnDocument = vi.fn();
    document.addEventListener("keydown", seenOnDocument);
    await user.keyboard("{Escape}");
    document.removeEventListener("keydown", seenOnDocument);

    expect(seenOnDocument).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("heading", { name: "Delete this draft?" }),
    ).toBeNull();
    expect(screen.getByLabelText("Note")).toHaveValue("stay");
    expect(onCancel).not.toHaveBeenCalled();
  });
});
