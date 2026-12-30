import type { ComponentProps, ReactNode } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { FunctionReturnType } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setCachedPassage } from "@/lib/esv-passage-cache";
import {
  editDraftClientKey,
  newDraftClientKey,
  readLocalDraft,
} from "@/lib/note-draft";
import {
  createPlainTextNoteBody,
  noteBodyToPlainText,
} from "@/lib/note-inline-content";
import { convexMock } from "@/test/convex-mock";
import { esvChapter, signedInUser, tutorialStatus } from "@/test/fixtures";
import { renderWithProviders } from "@/test/render-with-providers";
import { toEsvQuery } from "../../../shared/esv-query";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { PassageChapterView } from "./passage-chapter-view";
import type { VerseTextPaneProps } from "./view/verse-text-pane";

/*
 * Which verse rows React renders when the reader hovers or types. The real
 * reader runs here, with the real chapter cache and note autosave, because any
 * hook in between can hand every row a new prop.
 */

const { renders, listRenders } = vi.hoisted(() => ({
  renders: [] as number[],
  listRenders: { count: 0 },
}));

// The list itself draws the chapter's one subheading, so this counts how often
// the list renders.
vi.mock("./section-heading", async (importOriginal) => {
  const { SectionHeading } =
    await importOriginal<typeof import("./section-heading")>();
  return {
    SectionHeading: (props: ComponentProps<typeof SectionHeading>) => {
      listRenders.count += 1;
      return <SectionHeading {...props} />;
    },
  };
});

// Every row passes this new objects on each render, so it renders exactly when
// its row does.
vi.mock("./view/verse-text-pane", async (importOriginal) => {
  const { VerseTextPane } =
    await importOriginal<typeof import("./view/verse-text-pane")>();
  return {
    VerseTextPane: (props: VerseTextPaneProps) => {
      renders.push(props.verseNumber);
      return <VerseTextPane {...props} />;
    },
  };
});

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => () => Promise.resolve(),
}));
vi.mock("@/lib/use-tabs", () => {
  const tabs = { openTab: vi.fn(), navigateActiveTab: vi.fn() };
  return { useTabs: () => tabs };
});
vi.mock("@/lib/use-theme", () => ({ useTheme: () => ({ darkMode: false }) }));
vi.mock("@/hooks/use-drag-auto-scroll", () => ({ useDragAutoScroll: vi.fn() }));
vi.mock("@/components/memory/memorize/memorize-context", () => {
  const sheet = { open: vi.fn() };
  return { useMemorizeSheet: () => sheet };
});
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

type ChapterNotes = FunctionReturnType<
  typeof api.noteVerseLinks.getNotesForChapter
>;
type ChapterDrafts = FunctionReturnType<typeof api.noteDrafts.listForChapter>;
type SavedVerses = FunctionReturnType<typeof api.savedVerses.listForChapter>;

function john(startVerse: number, endVerse = startVerse) {
  return { book: "John", chapter: 1, startVerse, endVerse };
}

function savedNote(startVerse: number, endVerse = startVerse) {
  const content = `Note on ${startVerse}-${endVerse}`;
  return {
    verseRef: john(startVerse, endVerse),
    notes: [
      {
        _id: `note-${startVerse}-${endVerse}` as Id<"notes">,
        content,
        body: createPlainTextNoteBody(content),
        tags: [],
        createdAt: 1,
        updatedAt: 1,
      },
    ],
  };
}

function savedDraft(verse: number, text: string): ChapterDrafts[number] {
  const body = createPlainTextNoteBody(text);
  return {
    _id: `draft-${verse}` as Id<"noteDrafts">,
    createdAt: 10,
    clientKey: newDraftClientKey("John", 1, `new:${verse}:${verse}`),
    content: noteBodyToPlainText(body),
    body,
    tags: [],
    ...john(verse),
    updatedAt: 10,
  };
}

function heart(startVerse: number, endVerse: number): SavedVerses[number] {
  return {
    _id: `heart-${startVerse}` as Id<"savedVerses">,
    verseRefId: `ref-${startVerse}` as Id<"verseRefs">,
    createdAt: 1,
    ...john(startVerse, endVerse),
    stopsMemorizing: false,
  };
}

const MEMORIZED_17_19: SavedVerses[number]["passage"] = {
  passageMemoryId: "passage-1" as Id<"passageMemory">,
  packId: "pack-1" as Id<"packs">,
  title: "John 1:17–19",
  status: "building",
  dueAt: 0,
  learnedVerses: 1,
  totalVerses: 3,
  chapterCount: 1,
  isFirstChapter: true,
  startVerse: 17,
  endVerse: 19,
  verseStates: [
    { verse: 17, state: "memorized" },
    { verse: 18, state: "learning" },
    { verse: 19, state: "upNext" },
  ],
};

const chapterNotes = convexMock.query(api.noteVerseLinks.getNotesForChapter);
const chapterDrafts = convexMock.query(api.noteDrafts.listForChapter);

function setUp({
  notes = [],
  drafts = [],
}: { notes?: ChapterNotes; drafts?: ChapterDrafts } = {}) {
  chapterNotes.mockReturnValue(notes);
  chapterDrafts.mockReturnValue(drafts);
  return renderWithProviders(
    <PassageChapterView
      book="John"
      chapter={1}
      focusRange={null}
      openNotesInFocusRange={false}
      isFocusMode={false}
      toggleFocusMode={vi.fn()}
    />,
  );
}

function verseElement(container: HTMLElement, verse: number): HTMLElement {
  return container.querySelector<HTMLElement>(
    `[data-verse-number="${verse}"]`,
  )!;
}

/** Let effects and animations that follow a click finish, then start counting. */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
  renders.length = 0;
  expect(listRenders.count).toBeGreaterThan(0);
  listRenders.count = 0;
}

function renderedVerses(): number[] {
  return [...new Set(renders)].sort((a, b) => a - b);
}

function typeInto(editor: HTMLElement, value: string) {
  const text = document.createTextNode(value);
  editor.replaceChildren(text);
  window.getSelection()?.collapse(text, text.length);
  fireEvent.input(editor);
}

/**
 * Types one key at a time as a browser delivers them: React's microtasks run
 * between keys, but its scheduled work doesn't get a turn. `act` would run it.
 * Returns the errors the keys caused.
 */
async function typeWithoutPausing(
  editor: HTMLElement,
  value: string,
): Promise<string[]> {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const before = environment.IS_REACT_ACT_ENVIRONMENT;
  const errors: string[] = [];
  const onError = (event: ErrorEvent) => {
    event.preventDefault();
    errors.push(event.message);
  };
  window.addEventListener("error", onError);
  environment.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    for (let length = 1; length <= value.length; length += 1) {
      const text = document.createTextNode(value.slice(0, length));
      editor.replaceChildren(text);
      window.getSelection()?.collapse(text, text.length);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true }));
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
    }
  } finally {
    environment.IS_REACT_ACT_ENVIRONMENT = before;
    window.removeEventListener("error", onError);
  }
  return errors;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  const chapter = esvChapter(
    "John 1",
    Array.from({ length: 20 }, (_, i) => `Verse ${i + 1}`),
  );
  // Inside the memorized passage, so its rail runs past the heading.
  chapter.verses[17].heading = "Heading";
  chapter.verses[13].subheading = "Subheading";
  setCachedPassage(toEsvQuery("John", 1), chapter);
  const user = signedInUser();
  const tutorial = tutorialStatus();
  const hearts = [
    heart(1, 1),
    heart(9, 10),
    { ...heart(17, 19), passage: MEMORIZED_17_19 },
  ];
  const highlights: FunctionReturnType<typeof api.highlights.getForChapter> =
    [];
  convexMock.query(api.users.getMe).mockReturnValue(user);
  convexMock
    .query(api.userSettings.getTutorialStatus)
    .mockReturnValue(tutorial);
  convexMock.query(api.tags.listCatalog).mockReturnValue([]);
  convexMock.query(api.savedVerses.listForChapter).mockReturnValue(hearts);
  convexMock.query(api.highlights.getForChapter).mockReturnValue(highlights);
  convexMock
    .mutation(api.noteDrafts.upsert)
    .mockResolvedValue("draft-1" as Id<"noteDrafts">);
  convexMock.mutation(api.noteDrafts.remove).mockResolvedValue(null);
});

describe("hovering", () => {
  it("a verse renders no rows, even with a passage and an editor open", async () => {
    const { container } = setUp({
      notes: [savedNote(2), savedNote(5, 7)],
      drafts: [savedDraft(12, "Unfinished")],
    });
    fireEvent.click(screen.getByText("Note on 5-7"));
    await settle();

    for (const verse of [1, 2, 9, 12, 15]) {
      fireEvent.mouseEnter(verseElement(container, verse));
      fireEvent.mouseMove(verseElement(container, verse));
      fireEvent.mouseLeave(verseElement(container, verse));
    }
    expect(renderedVerses()).toEqual([]);
    expect(listRenders.count).toBe(0);
  });

  it("a passage note renders only the verses it covers", async () => {
    setUp({ notes: [savedNote(2), savedNote(5, 7)] });
    await settle();

    fireEvent.mouseOver(screen.getByText("Note on 5-7"));
    expect(renderedVerses()).toEqual([5, 6, 7]);
  });
});

describe("typing in a note", () => {
  it("renders only the row being edited, with another draft open", async () => {
    const { container } = setUp({
      notes: [savedNote(2), savedNote(5, 7)],
      drafts: [savedDraft(12, "Unfinished")],
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add a note to John 1:16" }),
    );
    await settle();
    const editor = container.querySelector<HTMLElement>(
      '[data-verse-row="16"] [contenteditable]',
    )!;

    for (const text of ["a", "a new", "a new thought"]) {
      typeInto(editor, text);
    }
    await waitFor(() => expect(localStorage.length).toBeGreaterThan(0));
    // The autosave to the server, too.
    await waitFor(
      () =>
        expect(convexMock.mutation(api.noteDrafts.upsert)).toHaveBeenCalled(),
      { timeout: 3000 },
    );
    expect(renderedVerses()).toEqual([16]);
    expect(listRenders.count).toBe(0);
    expect(editor).toHaveTextContent("a new thought");
  });

  // React stops with "Maximum update depth exceeded" when 50 renders in a row
  // each leave another one waiting, and a key can arrive before it runs.
  it.each([
    {
      note: "a new note",
      verse: 16,
      open: "Add a note to John 1:16",
      draftKey: newDraftClientKey("John", 1, "new:16:16"),
    },
    {
      note: "a saved note",
      verse: 2,
      open: "Edit note",
      draftKey: editDraftClientKey("note-2-2"),
    },
  ])(
    "keeps every key in $note when they arrive faster than React can settle",
    async ({ verse, open, draftKey }) => {
      const { container } = setUp({ notes: [savedNote(2)] });
      fireEvent.click(screen.getByRole("button", { name: open }));
      await settle();
      const editor = container.querySelector<HTMLElement>(
        `[data-verse-row="${verse}"] [contenteditable]`,
      )!;
      const text = "x".repeat(120);

      expect(await typeWithoutPausing(editor, text)).toEqual([]);
      await waitFor(() =>
        expect(readLocalDraft(signedInUser().id, draftKey)?.body).toEqual(
          createPlainTextNoteBody(text),
        ),
      );
    },
  );

  it("renders only the row of a saved note being edited", async () => {
    const { container } = setUp({ notes: [savedNote(2), savedNote(5, 7)] });
    fireEvent.click(screen.getAllByRole("button", { name: "Edit note" })[0]);
    await settle();
    const editor = container.querySelector<HTMLElement>(
      '[data-verse-row="2"] [contenteditable]',
    )!;

    typeInto(editor, "Changed");
    await waitFor(() => expect(renderedVerses()).toEqual([2]));
    expect(listRenders.count).toBe(0);
  });
});

describe("a verse with an open editor joining an open passage", () => {
  it("stays open with its editor as it fades out, and the passage gets the typed text", async () => {
    const { container } = setUp({
      notes: [savedNote(5, 7)],
      drafts: [savedDraft(6, "Unfinished")],
    });
    await settle();
    const row = container.querySelector<HTMLElement>('[data-verse-row="6"]')!;
    const editor = row.querySelector<HTMLElement>("[contenteditable]")!;
    typeInto(editor, "Still typing");

    fireEvent.click(screen.getByText("Note on 5-7"));

    expect(row).toBeInTheDocument();
    expect(row.querySelector("[contenteditable]")).toBe(editor);
    // Without its drafts the row would shrink to a closed verse as it fades.
    expect(row.querySelector("[data-notes-open]")).not.toBeNull();
    const inBlock = [
      ...container.querySelectorAll<HTMLElement>("[contenteditable]"),
    ].filter((element) => element !== editor);
    expect(inBlock).toHaveLength(1);
    expect(inBlock[0]).toHaveTextContent("Still typing");
  });
});
