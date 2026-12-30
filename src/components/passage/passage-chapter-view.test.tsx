import { useState, type ReactNode, type Ref } from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MotionGlobalConfig } from "framer-motion";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { NoteWithRef } from "@/components/notes/model/note-model";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  createPlainTextNoteBody,
  type NoteBody,
} from "@/lib/note-inline-content";
import { newDraftClientKey, type PersistableDraft } from "@/lib/note-draft";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { setDesktopViewport } from "@/test/viewport-size";
import type { Id } from "../../../convex/_generated/dataModel";

import { PassageChapterView } from "./passage-chapter-view";

const VERSE_COUNT = 14;

const { mutation, notesData, passage } = vi.hoisted(() => ({
  mutation: vi.fn(),
  notesData: { current: {} },
  passage: { current: {} },
}));

vi.mock("./hooks/use-chapter-notes-data", () => ({
  useChapterNotesData: () => notesData.current,
}));
vi.mock("@/hooks/use-esv-passage", () => ({
  useEsvPassage: () => passage.current,
}));
vi.mock("convex-helpers/react/cache", () => ({ useQuery: () => undefined }));
vi.mock("convex/react", () => ({ useMutation: () => mutation }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({ navigateActiveTab: vi.fn() }),
}));
vi.mock("@/lib/use-theme", () => ({ useTheme: () => ({ darkMode: false }) }));
vi.mock("@/hooks/use-live-now", () => ({ useLiveNow: () => 0 }));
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
}));
vi.mock("./passage-view-header", () => ({ PassageViewHeader: () => null }));
vi.mock("./chapter-notes-chrome", () => ({ ChapterNotesChrome: () => null }));
vi.mock("@/components/bible/chapter-pager", () => ({
  ChapterPager: () => null,
}));
vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({
    children,
    viewportRef,
  }: {
    children: ReactNode;
    viewportRef?: Ref<HTMLDivElement>;
  }) => <div ref={viewportRef}>{children}</div>,
}));
vi.mock("@/components/notes/note-editor", () => ({
  NoteEditor: ({
    verseRef,
    initialContent,
    onCancel,
  }: {
    verseRef: VerseRef;
    initialContent?: string;
    onCancel: () => void;
  }) => (
    <div role="group" aria-label={`Editor ${rangeLabel(verseRef)}`}>
      <p>{initialContent}</p>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </div>
  ),
}));

function rangeLabel(ref: { startVerse: number; endVerse: number }) {
  return ref.startVerse === ref.endVerse
    ? String(ref.startVerse)
    : `${ref.startVerse}-${ref.endVerse}`;
}

function verseRefOf(startVerse: number, endVerse: number): VerseRef {
  return { book: "Romans", chapter: 8, startVerse, endVerse };
}

function note(startVerse: number, endVerse = startVerse): NoteWithRef {
  const label = rangeLabel({ startVerse, endVerse });
  return {
    noteId: `note-${label}` as Id<"notes">,
    content: `Note on ${label}`,
    tags: [],
    verseRef: verseRefOf(startVerse, endVerse),
    createdAt: startVerse,
  };
}

function draft(
  startVerse: number,
  endVerse: number,
  text: string,
): PersistableDraft {
  const body: NoteBody = createPlainTextNoteBody(text);
  return {
    clientKey: newDraftClientKey(
      "Romans",
      8,
      `new:${String(startVerse)}:${String(endVerse)}`,
    ),
    body,
    content: text,
    tags: [],
    verseRef: verseRefOf(startVerse, endVerse),
    updatedAt: 1,
  };
}

function setChapter(notes: NoteWithRef[], chapterDrafts: PersistableDraft[]) {
  const singleVerseNotes = new Map<number, NoteWithRef[]>();
  const passageNotesByAnchor = new Map<number, NoteWithRef[]>();
  const verseToPassageAnchor = new Map<number, number>();
  for (const entry of notes) {
    const { startVerse, endVerse } = entry.verseRef;
    const map =
      startVerse === endVerse ? singleVerseNotes : passageNotesByAnchor;
    map.set(startVerse, [...(map.get(startVerse) ?? []), entry]);
    if (startVerse === endVerse) continue;
    for (let verse = startVerse; verse <= endVerse; verse += 1) {
      verseToPassageAnchor.set(verse, startVerse);
    }
  }
  notesData.current = {
    chapterScopedNotes: [],
    singleVerseNotes,
    passageNotesByAnchor,
    verseToPassageAnchor,
    chapterDrafts,
    chapterDraftsReady: true,
    chapterNotesReady: true,
    userId: "user_1",
    saveNewNote: vi.fn().mockResolvedValue(undefined),
    saveEditedNote: vi.fn().mockResolvedValue(undefined),
    deleteNote: vi.fn().mockResolvedValue(undefined),
  };
}

type FocusRange = { startVerse: number; endVerse: number };

function Reader({ searchHit }: { searchHit: FocusRange | null }) {
  const [isFocusMode, setIsFocusMode] = useState(false);
  return (
    <TooltipProvider delayDuration={0}>
      <PassageChapterView
        book="Romans"
        chapter={8}
        focusRange={searchHit}
        openNotesInFocusRange={searchHit !== null}
        isFocusMode={isFocusMode}
        toggleFocusMode={() => setIsFocusMode((prev) => !prev)}
      />
    </TooltipProvider>
  );
}

function renderChapter(
  notes: NoteWithRef[],
  {
    drafts = [],
    searchHit = null,
  }: { drafts?: PersistableDraft[]; searchHit?: FocusRange | null } = {},
) {
  setChapter(notes, drafts);
  const view = render(<Reader searchHit={searchHit} />);
  return {
    ...view,
    /** The chapter's drafts as saved now, as after typing in an editor. */
    setDrafts: (next: PersistableDraft[]) => {
      notesData.current = { ...notesData.current, chapterDrafts: next };
      view.rerender(<Reader searchHit={searchHit} />);
    },
    /** The chapter's notes as saved now, or `null` while they load. */
    setNotes: (next: NoteWithRef[] | null) => {
      setChapter(next ?? [], drafts);
      notesData.current = {
        ...notesData.current,
        chapterNotesReady: next !== null,
      };
      view.rerender(<Reader searchHit={searchHit} />);
    },
  };
}

/** JSDOM elements have no scrollTo. */
const scrollTo = vi.fn();

const ALL_VERSES = Array.from({ length: VERSE_COUNT }, (_, i) => i + 1);

function shownVerses(container: HTMLElement): number[] {
  return [...container.querySelectorAll("[data-verse-number]")].map((row) =>
    Number(row.getAttribute("data-verse-number")),
  );
}

/** The verses in each open block, once leaving rows have finished leaving. */
async function expectBlocks(container: HTMLElement, blocks: number[][]) {
  await waitFor(() => {
    expect(shownVerses(container)).toEqual(ALL_VERSES);
    expect(
      [...container.querySelectorAll<HTMLElement>("[data-retarget-owner]")].map(
        shownVerses,
      ),
    ).toEqual(blocks);
  });
}

function range(startVerse: number, endVerse: number): number[] {
  return ALL_VERSES.slice(startVerse - 1, endVerse);
}

/** A pill in an open block that closes this passage and opens another. */
function switchPill(label: string) {
  return screen.getByRole("button", { name: `Switch to Romans 8:${label}` });
}

function versePill(verse: number) {
  return screen.getByRole("button", { name: `Verse ${verse} note` });
}

function verseCard(verse: number) {
  return screen.getByRole("group", { name: `Notes on verse ${verse}` });
}

/** Which notes' text is on the page, open or in a margin bubble. */
async function expectNoteText(shown: string[], hidden: string[] = []) {
  await waitFor(() => {
    for (const label of shown) {
      expect(screen.getAllByText(`Note on ${label}`)).toHaveLength(1);
    }
    for (const label of hidden) {
      expect(screen.queryByText(`Note on ${label}`)).not.toBeInTheDocument();
    }
  });
}

function press(key: string) {
  fireEvent.keyDown(document, { key, code: `Key${key.toUpperCase()}` });
}

// Closing blocks still leave through their exit animation; it just takes no time.
beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

beforeEach(() => {
  mutation.mockReset().mockResolvedValue(undefined);
  scrollTo.mockReset();
  Element.prototype.scrollTo = scrollTo;
  passage.current = {
    data: {
      copyright: "",
      verses: ALL_VERSES.map((number) => ({
        number,
        text: `Text of verse ${number}`,
      })),
    },
    loading: false,
    error: null,
    retry: vi.fn(),
  };
});

describe("PassageChapterView when a heart can't be saved", () => {
  const BANNER = "Couldn't update heart. Please try again.";

  beforeAll(setDesktopViewport);

  /** Hearts verse 1. The save stays open until `failSave`. */
  async function heartFirstVerse() {
    const user = userEvent.setup();
    const { container } = renderChapter([]);
    const firstVerse = container.querySelector<HTMLElement>(
      '[data-verse-number="1"]',
    );
    if (!firstVerse) throw new Error("Expected verse 1");
    const heart = within(firstVerse).getByRole("button", {
      name: "Heart Verse",
    });
    // jsdom lays nothing out; a zero rect reads as scrolled out of view.
    heart.getBoundingClientRect = () => new DOMRect(300, 200, 36, 36);
    let failSave: (error: Error) => void = () => {};
    mutation.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        failSave = reject;
      }),
    );
    await user.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("dialog", { name: "Saved to your hearts" }),
    ).toBeInTheDocument();
    return { user, heart, failSave: () => failSave(new Error("server error")) };
  }

  it("takes the heart back and says so in its popover", async () => {
    const { user, heart, failSave } = await heartFirstVerse();

    failSave();
    const failed = await screen.findByRole("dialog", {
      name: "Couldn't save heart",
    });
    expect(failed).toHaveAccessibleDescription(
      "Romans 8:1 isn't in your hearts.",
    );
    expect(within(failed).getByRole("alert")).toBeInTheDocument();
    expect(
      within(failed).queryByRole("button", { name: "Memorize" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(BANNER)).not.toBeInTheDocument();
    expect(heart).toHaveAttribute("aria-pressed", "false");

    await user.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(mutation).toHaveBeenCalledTimes(2);
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(heart).toHaveFocus();
    expect(
      screen.getByRole("dialog", { name: "Saved to your hearts" }),
    ).toBeInTheDocument();
  });

  it("says so in the banner once its popover is closed", async () => {
    const { user, heart, failSave } = await heartFirstVerse();
    await user.click(screen.getByRole("button", { name: "Not now" }));

    failSave();
    expect(await screen.findByText(BANNER)).toBeInTheDocument();
    await waitFor(() => expect(heart).toHaveAttribute("aria-pressed", "false"));
    expect(
      screen.queryByRole("dialog", { name: "Couldn't save heart" }),
    ).not.toBeInTheDocument();
  });
});

describe("PassageChapterView with overlapping passage notes", () => {
  it.each<[string, NoteWithRef[], number[][]]>([
    ["partial overlap", [note(1, 5), note(3, 8)], [range(1, 5)]],
    [
      "ranges that only touch",
      [note(1, 4), note(5, 8)],
      [range(1, 4), range(5, 8)],
    ],
  ])("Expand all shows each verse once: %s", async (_name, notes, blocks) => {
    const { container } = renderChapter(notes);
    press("e");
    await expectBlocks(container, blocks);

    // A second press closes them all.
    press("e");
    await expectBlocks(container, []);
    await expectNoteText(notes.map((entry) => rangeLabel(entry.verseRef)));
  });

  it("switches between partly overlapping passages from the pill", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(3, 8)]);

    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await expectNoteText(["1-5"], ["3-8"]);

    await user.click(switchPill("3-8"));
    await expectBlocks(container, [range(3, 8)]);
    // The first passage starts outside this block, so it is back in the margin.
    await expectNoteText(["3-8", "1-5"]);

    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
  });

  it("switches to a passage inside the open one, and back", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(2, 9), note(4, 6)]);
    press("e");
    await expectBlocks(container, [range(2, 9)]);

    await user.click(switchPill("4-6"));
    await expectBlocks(container, [range(4, 6)]);
    await user.click(screen.getByText("Note on 2-9"));
    await expectBlocks(container, [range(2, 9)]);
  });

  it("closes both neighbours when the middle of a chain opens", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([
      note(1, 4),
      note(3, 7),
      note(6, 10),
      note(12, 13),
    ]);
    press("e");
    await expectBlocks(container, [range(1, 4), range(6, 10), range(12, 13)]);

    await user.click(switchPill("3-7"));
    await expectBlocks(container, [range(3, 7), range(12, 13)]);
    expect(switchPill("6-10")).toBeInTheDocument();
  });

  it("Expand all closes a passage that overlaps the ones it opens", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(3, 8)]);
    await user.click(screen.getByText("Note on 3-8"));
    await expectBlocks(container, [range(3, 8)]);

    press("e");
    await expectBlocks(container, [range(1, 5)]);
  });

  it("opens notes on the same first verse together", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(1, 8)]);
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 8)]);
    await expectNoteText(["1-5", "1-8"]);
  });

  it.each<[string, FocusRange, number[]]>([
    ["the exact passage", { startVerse: 3, endVerse: 8 }, range(3, 8)],
    [
      "one of the passages it covers",
      { startVerse: 4, endVerse: 5 },
      range(1, 5),
    ],
  ])("a search hit opens %s", async (_name, searchHit, block) => {
    const { container } = renderChapter([note(1, 5), note(3, 8)], {
      searchHit,
    });
    await expectBlocks(container, [block]);
  });

  it("scrolls to a search hit again when notes load, but not when one is added or deleted", () => {
    const { setNotes } = renderChapter([note(1, 5)], {
      searchHit: { startVerse: 3, endVerse: 3 },
    });
    setNotes(null);
    scrollTo.mockClear();

    setNotes([note(1, 5)]);
    expect(scrollTo).toHaveBeenCalledTimes(1);

    setNotes([note(1, 5), note(9)]);
    setNotes([note(9)]);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });
});

describe("PassageChapterView with verse notes inside a passage", () => {
  it("opens a verse note beside the passage note, one verse at a time", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(2), note(4)]);
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await expectNoteText(["1-5"], ["2", "4"]);
    expect(versePill(4)).toHaveAttribute("aria-pressed", "false");

    await user.click(versePill(4));
    await expectNoteText(["1-5", "4"], ["2"]);
    expect(within(verseCard(4)).getByText("Note on 4")).toBeInTheDocument();
    expect(versePill(4)).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll("[data-verse-lit=open]")).toHaveLength(1);

    await user.click(versePill(2));
    await expectNoteText(["1-5", "2"], ["4"]);

    await user.click(versePill(2));
    await expectNoteText(["1-5"], ["2", "4"]);
    await expectBlocks(container, [range(1, 5)]);
  });

  it("closes only the verse note with its ×, and everything with Collapse", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(4)]);
    await user.click(screen.getByText("Note on 1-5"));
    await user.click(versePill(4));
    await expectNoteText(["1-5", "4"]);

    await user.click(
      screen.getByRole("button", { name: "Close verse 4 notes" }),
    );
    await expectNoteText(["1-5"], ["4"]);
    await expectBlocks(container, [range(1, 5)]);

    await user.click(versePill(4));
    await expectNoteText(["1-5", "4"]);
    await user.click(screen.getAllByRole("button", { name: "Collapse" })[0]);
    await expectBlocks(container, []);
  });

  it.each([false, true])(
    "keeps an open verse note when its passage opens (Focus mode: %s)",
    async (focusMode) => {
      const user = userEvent.setup();
      const { container } = renderChapter([note(1, 5), note(4)]);
      if (focusMode) press("f");
      await user.click(screen.getByText("Note on 4"));
      await user.click(screen.getByText("Note on 1-5"));

      await expectBlocks(container, [range(1, 5)]);
      await expectNoteText(["1-5", "4"]);
      expect(within(verseCard(4)).getByText("Note on 4")).toBeInTheDocument();
      expect(versePill(4)).toHaveAttribute("aria-pressed", "true");
    },
  );

  it("keeps the verse note opened last when a passage opens over two", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([
      note(1, 5),
      note(2),
      note(4),
      note(9),
    ]);
    for (const verse of [9, 4, 2]) {
      await user.click(screen.getByText(`Note on ${verse}`));
    }
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await expectNoteText(["1-5", "2", "9"], ["4"]);
  });

  it("keeps an open verse note only if the passage switched to has it", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([
      note(1, 5),
      note(3, 8),
      note(4),
      note(7),
    ]);
    await user.click(screen.getByText("Note on 1-5"));
    await user.click(versePill(4));
    await user.click(switchPill("3-8"));
    await expectBlocks(container, [range(3, 8)]);
    await expectNoteText(["3-8", "4"], ["7"]);

    await user.click(versePill(7));
    await expectNoteText(["3-8", "7"], ["4"]);
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await waitFor(() =>
      expect(
        screen.queryByRole("group", { name: /^Notes on verse/ }),
      ).not.toBeInTheDocument(),
    );
  });

  it("keeps a verse note's editor open when its passage opens", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(4)]);
    const row = container.querySelector<HTMLElement>('[data-verse-row="4"]')!;
    await user.click(within(row).getByText("Note on 4"));
    // The closed bubble has its own edit button until it has faded out.
    await waitFor(() =>
      expect(
        within(row).getAllByRole("button", { name: "Edit note" }),
      ).toHaveLength(1),
    );
    await user.click(within(row).getByRole("button", { name: "Edit note" }));
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await waitFor(() =>
      expect(screen.getAllByRole("group", { name: "Editor 4" })).toHaveLength(
        1,
      ),
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expectNoteText(["1-5", "4"]);
  });

  it("edits a verse note in its own card", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(4)]);
    await user.click(screen.getByText("Note on 1-5"));
    await user.click(versePill(4));
    await user.click(
      within(verseCard(4)).getByRole("button", { name: "Edit note" }),
    );
    await waitFor(() =>
      expect(screen.getAllByRole("group", { name: "Editor 4" })).toHaveLength(
        1,
      ),
    );
    await expectBlocks(container, [range(1, 5)]);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expectNoteText(["1-5", "4"]);
  });

  it("lights up the verses a pill is about", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(3, 8)]);
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);

    await user.hover(switchPill("3-8"));
    const lit = [
      ...container.querySelectorAll<HTMLElement>("[data-verse-lit=pointed]"),
    ].flatMap(shownVerses);
    expect(lit).toEqual([3, 4, 5]);
  });
});

describe("PassageChapterView overlapping passages in Focus mode", () => {
  function openBlock(container: HTMLElement) {
    return container.querySelector<HTMLElement>("[data-retarget-owner]");
  }

  it("switches passages and keeps the open one in focus", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(3, 8)]);
    press("f");
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);

    await user.click(switchPill("3-8"));
    await expectBlocks(container, [range(3, 8)]);
    expect(openBlock(container)).toHaveStyle({ opacity: "1" });
    expect(container.querySelector('[data-verse-row="1"]')).toHaveClass(
      "pointer-events-none",
    );
  });

  it("opens a verse note inside the passage without leaving it", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(4), note(9)]);
    press("f");
    await user.click(screen.getByText("Note on 1-5"));
    await user.click(versePill(4));
    await expectBlocks(container, [range(1, 5)]);
    await expectNoteText(["1-5", "4"]);
    expect(openBlock(container)).toHaveStyle({ opacity: "1" });
  });

  it("keeps a passage and its open verse note when it turns on", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(4), note(8, 10)]);
    await user.click(screen.getByText("Note on 8-10"));
    await user.click(screen.getByText("Note on 1-5"));
    await user.click(versePill(4));
    await expectBlocks(container, [range(1, 5), range(8, 10)]);

    press("f");
    await expectBlocks(container, [range(1, 5)]);
    await expectNoteText(["1-5", "4"]);
  });
});

describe("PassageChapterView drafts over passage notes", () => {
  it("keeps a draft open when a passage opens over it", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5)], {
      drafts: [draft(4, 9, "Unfinished")],
    });
    await expectBlocks(container, [range(4, 9)]);

    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 9)]);
    const editor = screen.getByRole("group", { name: "Editor 4-9" });
    expect(within(editor).getByText("Unfinished")).toBeInTheDocument();
    await expectNoteText(["1-5"]);

    // Collapse closes the saved note, never the draft.
    await user.click(screen.getAllByRole("button", { name: "Collapse" })[0]);
    await expectBlocks(container, [range(4, 9)]);
    expect(
      screen.getByRole("group", { name: "Editor 4-9" }),
    ).toBeInTheDocument();
  });

  it("keeps an edit open when switching to a passage it overlaps", async () => {
    const user = userEvent.setup();
    const { container } = renderChapter([note(1, 5), note(3, 8)]);
    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    await user.click(screen.getByRole("button", { name: "Edit note" }));
    await expectBlocks(container, [range(1, 5)]);
    await user.click(switchPill("3-8"));

    await expectBlocks(container, [range(1, 8)]);
    expect(screen.getAllByRole("group", { name: "Editor 1-5" })).toHaveLength(
      1,
    );
    await expectNoteText(["3-8"]);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await expectBlocks(container, [range(3, 8)]);
    await expectNoteText(["1-5", "3-8"]);
  });

  it("shows a one-verse draft inside a passage, with its latest text", async () => {
    const user = userEvent.setup();
    const { container, setDrafts } = renderChapter([note(1, 5)], {
      drafts: [draft(4, 4, "First words")],
    });
    setDrafts([draft(4, 4, "First words, then more")]);

    await user.click(screen.getByText("Note on 1-5"));
    await expectBlocks(container, [range(1, 5)]);
    const editor = screen.getByRole("group", { name: "Editor 4" });
    expect(
      within(editor).getByText("First words, then more"),
    ).toBeInTheDocument();
  });
});
