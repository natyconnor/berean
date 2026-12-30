import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fakeVerseRowActions } from "@/test/verse-row-actions";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { PassageGroupWithNotes } from "./passage-group-with-notes";
import type { PassageRailMark } from "../passage-heart-rail";

vi.mock("@/components/notes/note-editor", () => ({
  NoteEditor: ({
    onRetargetVerse,
  }: {
    onRetargetVerse?: (nextRef: VerseRef, snapshot: unknown) => void;
  }) => (
    <div
      data-testid="note-editor"
      data-has-retarget={onRetargetVerse ? "yes" : "no"}
    />
  ),
}));

const verseRef: VerseRef = {
  book: "John",
  chapter: 1,
  startVerse: 15,
  endVerse: 17,
};

const THREE_VERSES = [
  { verseNumber: 15, text: "John bore witness" },
  { verseNumber: 16, text: "And from his fullness" },
  { verseNumber: 17, text: "For the law" },
];

/** A passage group in John 1 with no notes; `props` changes what a test needs. */
function TestGroup(
  props: Partial<ComponentProps<typeof PassageGroupWithNotes>>,
) {
  return (
    <TooltipProvider>
      <PassageGroupWithNotes
        verses={THREE_VERSES}
        passageNotes={[]}
        singleNotesByVerse={new Map()}
        currentChapter={{ book: "John", chapter: 1 }}
        highlightsByVerse={new Map()}
        closedPassageGroups={[]}
        openVerseKeys={new Set()}
        editingNoteIds={new Set()}
        draftsForAnchor={[]}
        actions={{
          ...fakeVerseRowActions(),
          retargetNewDraft: vi.fn(),
          retargetEditNote: vi.fn(),
        }}
        onOpenPassageNotes={vi.fn()}
        onCollapse={vi.fn()}
        {...props}
      />
    </TooltipProvider>
  );
}

function renderGroup(
  retargetingEditorKey: string | null,
  inPlaceRetargetActive = true,
) {
  return render(
    <TestGroup
      draftsForAnchor={[
        {
          editorKey: "new:16:16",
          verseRef,
          snapshot: { body: "kept", tags: [] },
        },
      ]}
      retargetingEditorKey={retargetingEditorKey}
      inPlaceRetargetActive={inPlaceRetargetActive}
    />,
  );
}

const selectionBar = {
  reference: "John 1:15–17",
  hearted: false,
  stopsMemorizing: false,
  onToggleHeart: vi.fn(),
  onClear: vi.fn(),
};

function renderSelectedGroup(
  verses: Array<{ verseNumber: number; text: string }>,
  bar: typeof selectionBar | null = selectionBar,
  passageRailByVerse?: ReadonlyMap<number, PassageRailMark>,
) {
  return render(
    <TestGroup
      verses={verses}
      selectionBar={bar}
      passageRailByVerse={passageRailByVerse}
    />,
  );
}

describe("PassageGroupWithNotes selection bar", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("puts the bar on a 2+ verse selection with no heart column", () => {
    renderSelectedGroup(THREE_VERSES);

    const bar = screen.getByRole("toolbar", {
      name: "Selected verses, John 1:15–17",
    });
    expect(bar).toHaveClass("absolute", "-top-4");
    expect(
      within(bar).getByRole("button", { name: "Heart Verses" }),
    ).toBeInTheDocument();
    expect(
      within(bar).queryByRole("button", { name: "Memorize" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Heart Verse" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Unheart" }),
    ).not.toBeInTheDocument();
  });

  it("shows no bar for a single verse or when the group is not selected", () => {
    const { unmount } = renderSelectedGroup(THREE_VERSES.slice(0, 1));
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
    unmount();

    renderSelectedGroup(THREE_VERSES, null);
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
  });

  it("pins the bar to the shell's bottom edge on touch screens", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    renderSelectedGroup(THREE_VERSES);

    const bar = screen.getByRole("toolbar");
    expect(bar).not.toHaveClass("absolute");
    expect(bar.parentElement?.lastElementChild).toBe(bar);
    expect(screen.getByRole("button", { name: "Heart Verses" })).toHaveClass(
      "h-11",
    );
  });

  it("keeps a memorized passage's rail and heart beside the selected verses", () => {
    const { container } = renderSelectedGroup(
      THREE_VERSES,
      selectionBar,
      new Map<number, PassageRailMark>([
        [
          15,
          {
            stroke: "solid",
            heart: {
              learnedFraction: 0.5,
              tooltip: "John 1 · memorizing · 25 of 51 learned",
              ariaLabel:
                "John 1, hearted. Memorizing: 25 of 51 verses learned. Remove heart",
              title: "John 1",
              onUnheart: vi.fn(),
            },
          },
        ],
        [16, { stroke: "dashed", heart: null }],
      ]),
    );

    expect(
      screen.getByRole("button", { name: /John 1, hearted/ }),
    ).toBeInTheDocument();
    expect(
      Array.from(container.querySelectorAll("[data-passage-rail]"), (lane) =>
        lane.getAttribute("data-passage-rail"),
      ),
    ).toEqual(["solid", "dashed"]);
  });
});

describe("PassageGroupWithNotes retarget scope", () => {
  it("wires the overlay and composer layout id for the docked draft", () => {
    const { container } = renderGroup("new:16:16");

    expect(container.querySelector("[data-retarget-owner]")).toHaveAttribute(
      "data-retarget-owner",
      "true",
    );
    expect(container.querySelector("[data-draft-layout-id]")).toHaveAttribute(
      "data-draft-layout-id",
      "draft-new:16:16",
    );
    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
  });

  it("does not use retarget skip-enter on first grouping", () => {
    const { container } = renderGroup("new:16:16", false);

    expect(container.querySelector("[data-retarget-owner]")).toHaveAttribute(
      "data-retarget-owner",
      "false",
    );
    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
  });

  it("does not skip enter on a group that does not dock the nudged draft", () => {
    const { container } = render(
      <TestGroup
        verses={[{ verseNumber: 3, text: "And God said" }]}
        currentChapter={{ book: "Genesis", chapter: 1 }}
        retargetingEditorKey="new:16:16"
      />,
    );

    expect(container.querySelector("[data-retarget-owner]")).toHaveAttribute(
      "data-retarget-owner",
      "false",
    );
    expect(screen.queryByTestId("note-editor")).toBeNull();
  });

  it("shows a collapsed saved note docked on a draft group without expanding it", () => {
    render(
      <TestGroup
        verses={[
          { verseNumber: 4, text: "In him was life" },
          { verseNumber: 12, text: "But to all who did receive him" },
        ]}
        closedPassageGroups={[
          {
            anchorVerse: 12,
            notes: [
              {
                noteId: "john-12-15" as never,
                content: "Children of God",
                tags: [],
                verseRef: {
                  book: "John",
                  chapter: 1,
                  startVerse: 12,
                  endVerse: 15,
                },
                createdAt: 1,
              },
            ],
          },
        ]}
        draftsForAnchor={[
          {
            editorKey: "new:4:4",
            verseRef: {
              book: "John",
              chapter: 1,
              startVerse: 4,
              endVerse: 12,
            },
          },
        ]}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Open John 1:12-15" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Children of God")).not.toBeInTheDocument();
  });

  it("wires overlay retarget for a saved passage note being edited", () => {
    render(
      <TestGroup
        passageNotes={[
          {
            noteId: "note-15-17" as never,
            content: "Grace and truth",
            tags: [],
            verseRef,
            createdAt: 1,
          },
        ]}
        editingNoteIds={new Set(["note-15-17" as never])}
        savedEditOverrides={
          new Map([["note-15-17" as never, { verseRef, rangeDirty: false }]])
        }
      />,
    );

    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
  });

  it("hides the saved single's side pill when that note is being retargeted to a passage", () => {
    render(
      <TestGroup
        verses={[
          { verseNumber: 12, text: "But to all who did receive him" },
          { verseNumber: 13, text: "who were born" },
        ]}
        singleNotesByVerse={
          new Map([
            [
              12,
              [
                {
                  noteId: "note-12" as never,
                  content: "Children of God",
                  tags: [],
                  verseRef: {
                    book: "John",
                    chapter: 1,
                    startVerse: 12,
                    endVerse: 12,
                  },
                  createdAt: 1,
                },
              ],
            ],
            [
              13,
              [
                {
                  noteId: "note-13" as never,
                  content: "Other note stays",
                  tags: [],
                  verseRef: {
                    book: "John",
                    chapter: 1,
                    startVerse: 13,
                    endVerse: 13,
                  },
                  createdAt: 2,
                },
              ],
            ],
          ])
        }
        editingNoteIds={new Set(["note-12" as never])}
        editComposersForAnchor={[
          {
            noteId: "note-12" as never,
            editorKey: "edit:note-12",
            verseRef: {
              book: "John",
              chapter: 1,
              startVerse: 12,
              endVerse: 13,
            },
            originalVerseRef: {
              book: "John",
              chapter: 1,
              startVerse: 12,
              endVerse: 12,
            },
            snapshot: { body: "Children of God", tags: [] },
            savedBaseline: {
              content: "Children of God",
              tags: [],
              verseRef: {
                book: "John",
                chapter: 1,
                startVerse: 12,
                endVerse: 12,
              },
            },
          },
        ]}
      />,
    );

    expect(screen.getByTestId("note-editor")).toBeInTheDocument();
    expect(screen.queryByText("v12")).not.toBeInTheDocument();
    expect(screen.getByText("v13")).toBeInTheDocument();
  });
});
