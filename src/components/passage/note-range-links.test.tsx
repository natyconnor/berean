import type { ReactNode } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { newDraftClientKey } from "@/lib/note-draft";
import { noteBodyToPlainText, type NoteBody } from "@/lib/note-inline-content";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import { PassageChapterView } from "./passage-chapter-view";

/*
 * Changing a note's range can move its editor to another component, which
 * remounts it from a snapshot. These run the real passage view and the real
 * editors, so they cover every step the note body passes through.
 */

const { queries, mutate } = vi.hoisted(() => ({
  queries: new Map<string, unknown>(),
  mutate: vi.fn<(name: string, args: unknown) => Promise<unknown>>(),
}));

vi.mock("convex-helpers/react/cache", () => ({
  useQuery: (reference: FunctionReference<"query">) =>
    queries.get(getFunctionName(reference)),
}));
vi.mock("convex/react", () => {
  const convex = {
    connectionState: () => ({ isWebSocketConnected: true }),
    subscribeToConnectionState: () => () => undefined,
  };
  return {
    useMutation: (reference: FunctionReference<"mutation">) => {
      const name = getFunctionName(reference);
      return (args: unknown) => mutate(name, args);
    },
    useConvex: () => convex,
  };
});
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));
vi.mock("@/lib/use-tabs", () => {
  const tabs = { openTab: vi.fn(), navigateActiveTab: vi.fn() };
  return { useTabs: () => tabs };
});
vi.mock("@/lib/use-theme", () => ({ useTheme: () => ({ darkMode: false }) }));
vi.mock("@/hooks/use-esv-passage", () => {
  const passage = {
    data: {
      copyright: "",
      verses: Array.from({ length: 20 }, (_, i) => ({
        number: i + 1,
        text: `Verse ${i + 1}`,
      })),
    },
    loading: false,
    error: null,
    retry: vi.fn(),
  };
  return { useEsvPassage: () => passage };
});
vi.mock("@/hooks/use-esv-reference", () => ({
  useEsvReference: () => ({ data: null, loading: false, error: null }),
  useDebouncedEsvReferenceValidation: () => ({
    status: "valid" as const,
    data: null,
  }),
}));
vi.mock("@/hooks/use-drag-auto-scroll", () => ({ useDragAutoScroll: vi.fn() }));
vi.mock("@/components/memory/memorize/memorize-context", () => ({
  useMemorizeSheet: () => ({ open: vi.fn() }),
}));
vi.mock("@/components/tutorial/tutorial-context", () => ({
  useTutorial: () => ({
    activeTour: null,
    activeStep: null,
    startTour: vi.fn(),
    isFocusModeTutorialComplete: true,
  }),
  useOptionalTutorial: () => null,
}));
vi.mock("./passage-view-header", () => ({ PassageViewHeader: () => null }));
vi.mock("./chapter-notes-chrome", () => ({ ChapterNotesChrome: () => null }));
vi.mock("@/components/bible/chapter-pager", () => ({
  ChapterPager: () => null,
}));
vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function john(startVerse: number, endVerse = startVerse) {
  return { book: "John", chapter: 1, startVerse, endVerse };
}

const LINK = {
  type: "verseRef" as const,
  label: "John 3:16",
  ref: { book: "John", chapter: 3, startVerse: 16, endVerse: 16 },
};

/** Every kind of content the editor stores: text, links and line breaks. */
const LINKED_BODY: NoteBody = {
  version: 1,
  segments: [
    { type: "text", text: "see " },
    LINK,
    { type: "lineBreak" },
    { type: "lineBreak" },
    { type: "text", text: "and all of " },
    {
      type: "verseRef",
      label: "Romans 8",
      ref: {
        book: "Romans",
        chapter: 8,
        startVerse: 1,
        endVerse: 39,
        scope: "chapter",
      },
    },
  ],
};

function savedNote(startVerse: number, endVerse: number) {
  return [
    {
      verseRef: john(startVerse, endVerse),
      notes: [
        {
          _id: "note-1",
          content: noteBodyToPlainText(LINKED_BODY),
          body: LINKED_BODY,
          tags: [],
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    },
  ];
}

function autosavedDraft(
  startVerse: number,
  endVerse: number,
  edit?: { noteId: string },
) {
  return [
    {
      clientKey: edit
        ? `edit/${edit.noteId}`
        : newDraftClientKey("John", 1, `new:${startVerse}:${endVerse}`),
      ...edit,
      content: noteBodyToPlainText(LINKED_BODY),
      body: LINKED_BODY,
      tags: [],
      ...john(startVerse, endVerse),
      updatedAt: 10,
    },
  ];
}

function renderChapter() {
  return render(
    <TooltipProvider>
      <PassageChapterView
        book="John"
        chapter={1}
        focusRange={null}
        openNotesInFocusRange={false}
        isFocusMode={false}
        toggleFocusMode={vi.fn()}
      />
    </TooltipProvider>,
  );
}

/** The range control on the open editor, which starts at verse 16. */
function rangeChip(endVerse: number): HTMLElement {
  return screen.getByRole("group", {
    name: formatVerseRef(john(16, endVerse)),
  });
}

/** Move the end of the range one verse, then wait for the old editor to go. */
async function moveEnd(from: number, to: number) {
  const chip = rangeChip(from);
  fireEvent.mouseEnter(chip);
  const name = to > from ? "Add next verse" : "Remove last verse";
  fireEvent.click(within(chip).getByRole("button", { name }));
  await waitFor(() => {
    expect(rangeChip(to)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Done" })).toHaveLength(1);
  });
}

function sentTo(name: string): unknown[] {
  return mutate.mock.calls
    .filter(([called]) => called === name)
    .map(([, args]) => args);
}

async function clickDone(savedWith: string) {
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(sentTo(savedWith)).toHaveLength(1));
}

beforeEach(() => {
  localStorage.clear();
  mutate.mockReset();
  mutate.mockResolvedValue("created-id");
  queries.clear();
  queries.set("users:getMe", { id: "user_1" });
  queries.set("tags:listCatalog", []);
  queries.set("noteVerseLinks:getNotesForChapter", []);
  queries.set("noteDrafts:listForChapter", []);
  queries.set("savedVerses:listForChapter", []);
  queries.set("highlights:getForChapter", []);
});

describe("changing a note's range keeps its verse links", () => {
  it("keeps a link typed into a new note", async () => {
    const { container } = renderChapter();
    fireEvent.click(
      screen.getByRole("button", { name: "Add a note to John 1:16" }),
    );

    const editor = container.querySelector<HTMLElement>("[contenteditable]")!;
    const text = document.createTextNode("see @John 3:16");
    editor.replaceChildren(text);
    window.getSelection()?.collapse(text, text.length);
    act(() => {
      fireEvent.input(editor);
    });
    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });
    await moveEnd(16, 17);
    await clickDone("notes:create");

    const [{ body }] = sentTo("notes:create") as [{ body: NoteBody }];
    expect(body.segments).toContainEqual(LINK);
    expect(sentTo("verseRefs:findOrCreate")).toEqual([john(16, 17)]);
  });

  it.each([
    ["growing", 16, 17],
    ["shrinking", 17, 16],
  ])(
    "keeps the whole body of a restored new draft when %s",
    async (_, from, to) => {
      queries.set("noteDrafts:listForChapter", autosavedDraft(16, from));
      renderChapter();

      await moveEnd(from, to);
      await clickDone("notes:create");

      expect(sentTo("notes:create")).toEqual([
        expect.objectContaining({ body: LINKED_BODY }),
      ]);
      expect(sentTo("verseRefs:findOrCreate")).toEqual([john(16, to)]);
    },
  );

  it.each([
    ["growing", 16, 17],
    ["shrinking", 17, 16],
  ])("keeps the whole body of a saved note when %s", async (_, from, to) => {
    queries.set("noteVerseLinks:getNotesForChapter", savedNote(16, from));
    renderChapter();
    fireEvent.click(screen.getByRole("button", { name: "Edit note" }));

    await moveEnd(from, to);
    await clickDone("notes:update");

    expect(sentTo("notes:update")).toEqual([
      { id: "note-1", body: LINKED_BODY, tags: [], verseRef: john(16, to) },
    ]);
  });

  it("keeps the body of a restored edit draft, there and back", async () => {
    queries.set("noteVerseLinks:getNotesForChapter", savedNote(16, 16));
    queries.set(
      "noteDrafts:listForChapter",
      autosavedDraft(16, 17, { noteId: "note-1" }),
    );
    renderChapter();
    fireEvent.click(
      screen.getByRole("button", { name: /^Edit (note|draft)$/ }),
    );

    await moveEnd(17, 16);
    await moveEnd(16, 17);
    await clickDone("notes:update");

    expect(sentTo("notes:update")).toEqual([
      {
        id: "note-1",
        body: LINKED_BODY,
        tags: [],
        verseRef: john(16, 17),
      },
    ]);
  });
});
