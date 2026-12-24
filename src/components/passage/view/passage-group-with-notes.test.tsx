import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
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

function renderGroup(
  retargetingEditorKey: string | null,
  withCallback: boolean,
  inPlaceRetargetActive = true,
) {
  return render(
    <TooltipProvider>
      <PassageGroupWithNotes
        verses={[
          { verseNumber: 15, text: "John bore witness" },
          { verseNumber: 16, text: "And from his fullness" },
          { verseNumber: 17, text: "For the law" },
        ]}
        passageNotes={[]}
        singleNotesByVerse={new Map()}
        currentChapter={{ book: "John", chapter: 1 }}
        highlightsByVerse={new Map()}
        closedPassageGroups={[]}
        openVerseKeys={new Set()}
        editingNoteIds={new Set()}
        draftsForAnchor={[
          {
            editorKey: "new:16:16",
            verseRef,
            snapshot: { body: "kept", tags: [] },
          },
        ]}
        retargetingEditorKey={retargetingEditorKey}
        inPlaceRetargetActive={inPlaceRetargetActive}
        onRetargetNewDraft={withCallback ? vi.fn() : undefined}
        onOpenPassageNotes={vi.fn()}
        onCloseVerseNotes={vi.fn()}
        onAddNote={vi.fn()}
        onOpenVerseNotes={vi.fn()}
        onEditNote={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onSaveEdit={vi.fn().mockResolvedValue(undefined)}
        onSaveNew={vi.fn().mockResolvedValue(undefined)}
        onCancelEditor={vi.fn()}
        onEditorDirtyChange={vi.fn()}
        onEditorFocus={vi.fn()}
        onStartCreatingPassageNote={vi.fn()}
        onNoteDeleteCleanup={vi.fn()}
        onPassageBubbleMouseEnter={vi.fn()}
        onPassageBubbleMouseLeave={vi.fn()}
        onCollapse={vi.fn()}
      />
    </TooltipProvider>,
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
    <TooltipProvider>
      <PassageGroupWithNotes
        verses={verses}
        passageNotes={[]}
        singleNotesByVerse={new Map()}
        currentChapter={{ book: "John", chapter: 1 }}
        highlightsByVerse={new Map()}
        closedPassageGroups={[]}
        openVerseKeys={new Set()}
        editingNoteIds={new Set()}
        draftsForAnchor={[]}
        onOpenPassageNotes={vi.fn()}
        onCloseVerseNotes={vi.fn()}
        onAddNote={vi.fn()}
        onOpenVerseNotes={vi.fn()}
        onEditNote={vi.fn()}
        onDelete={vi.fn().mockResolvedValue(undefined)}
        onSaveEdit={vi.fn().mockResolvedValue(undefined)}
        onSaveNew={vi.fn().mockResolvedValue(undefined)}
        onCancelEditor={vi.fn()}
        onEditorDirtyChange={vi.fn()}
        onEditorFocus={vi.fn()}
        onStartCreatingPassageNote={vi.fn()}
        onNoteDeleteCleanup={vi.fn()}
        onPassageBubbleMouseEnter={vi.fn()}
        onPassageBubbleMouseLeave={vi.fn()}
        onCollapse={vi.fn()}
        selectionBar={bar}
        passageRailByVerse={passageRailByVerse}
      />
    </TooltipProvider>,
  );
}

const THREE_VERSES = [
  { verseNumber: 15, text: "John bore witness" },
  { verseNumber: 16, text: "And from his fullness" },
  { verseNumber: 17, text: "For the law" },
];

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
    const { container } = renderGroup("new:16:16", true);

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
    const { container } = renderGroup("new:16:16", true, false);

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
      <TooltipProvider>
        <PassageGroupWithNotes
          verses={[{ verseNumber: 3, text: "And God said" }]}
          passageNotes={[]}
          singleNotesByVerse={new Map()}
          currentChapter={{ book: "Genesis", chapter: 1 }}
          highlightsByVerse={new Map()}
          closedPassageGroups={[]}
          openVerseKeys={new Set()}
          editingNoteIds={new Set()}
          draftsForAnchor={[]}
          retargetingEditorKey="new:16:16"
          onOpenPassageNotes={vi.fn()}
          onCloseVerseNotes={vi.fn()}
          onAddNote={vi.fn()}
          onOpenVerseNotes={vi.fn()}
          onEditNote={vi.fn()}
          onDelete={vi.fn().mockResolvedValue(undefined)}
          onSaveEdit={vi.fn().mockResolvedValue(undefined)}
          onSaveNew={vi.fn().mockResolvedValue(undefined)}
          onCancelEditor={vi.fn()}
          onEditorDirtyChange={vi.fn()}
          onEditorFocus={vi.fn()}
          onStartCreatingPassageNote={vi.fn()}
          onNoteDeleteCleanup={vi.fn()}
          onPassageBubbleMouseEnter={vi.fn()}
          onPassageBubbleMouseLeave={vi.fn()}
          onCollapse={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(container.querySelector("[data-retarget-owner]")).toHaveAttribute(
      "data-retarget-owner",
      "false",
    );
    expect(screen.queryByTestId("note-editor")).toBeNull();
  });

  it("shows a collapsed saved note docked on a draft group without expanding it", () => {
    render(
      <TooltipProvider>
        <PassageGroupWithNotes
          verses={[
            { verseNumber: 4, text: "In him was life" },
            { verseNumber: 12, text: "But to all who did receive him" },
          ]}
          passageNotes={[]}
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
          openVerseKeys={new Set()}
          singleNotesByVerse={new Map()}
          currentChapter={{ book: "John", chapter: 1 }}
          highlightsByVerse={new Map()}
          editingNoteIds={new Set()}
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
          onOpenPassageNotes={vi.fn()}
          onCloseVerseNotes={vi.fn()}
          onAddNote={vi.fn()}
          onOpenVerseNotes={vi.fn()}
          onEditNote={vi.fn()}
          onDelete={vi.fn().mockResolvedValue(undefined)}
          onSaveEdit={vi.fn().mockResolvedValue(undefined)}
          onSaveNew={vi.fn().mockResolvedValue(undefined)}
          onCancelEditor={vi.fn()}
          onEditorDirtyChange={vi.fn()}
          onEditorFocus={vi.fn()}
          onStartCreatingPassageNote={vi.fn()}
          onNoteDeleteCleanup={vi.fn()}
          onPassageBubbleMouseEnter={vi.fn()}
          onPassageBubbleMouseLeave={vi.fn()}
          onCollapse={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(
      screen.getByRole("button", { name: "Open John 1:12-15" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Children of God")).not.toBeInTheDocument();
  });

  it("wires overlay retarget for a saved passage note being edited", () => {
    render(
      <TooltipProvider>
        <PassageGroupWithNotes
          verses={[
            { verseNumber: 15, text: "John bore witness" },
            { verseNumber: 16, text: "And from his fullness" },
            { verseNumber: 17, text: "For the law" },
          ]}
          passageNotes={[
            {
              noteId: "note-15-17" as never,
              content: "Grace and truth",
              tags: [],
              verseRef,
              createdAt: 1,
            },
          ]}
          singleNotesByVerse={new Map()}
          currentChapter={{ book: "John", chapter: 1 }}
          highlightsByVerse={new Map()}
          closedPassageGroups={[]}
          openVerseKeys={new Set()}
          editingNoteIds={new Set(["note-15-17" as never])}
          draftsForAnchor={[]}
          onRetargetEditNote={vi.fn()}
          savedEditOverrides={
            new Map([["note-15-17" as never, { verseRef, rangeDirty: false }]])
          }
          onOpenPassageNotes={vi.fn()}
          onCloseVerseNotes={vi.fn()}
          onAddNote={vi.fn()}
          onOpenVerseNotes={vi.fn()}
          onEditNote={vi.fn()}
          onDelete={vi.fn().mockResolvedValue(undefined)}
          onSaveEdit={vi.fn().mockResolvedValue(undefined)}
          onSaveNew={vi.fn().mockResolvedValue(undefined)}
          onCancelEditor={vi.fn()}
          onEditorDirtyChange={vi.fn()}
          onEditorFocus={vi.fn()}
          onStartCreatingPassageNote={vi.fn()}
          onNoteDeleteCleanup={vi.fn()}
          onPassageBubbleMouseEnter={vi.fn()}
          onPassageBubbleMouseLeave={vi.fn()}
          onCollapse={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
  });

  it("hides the saved single's side pill when that note is being retargeted to a passage", () => {
    render(
      <TooltipProvider>
        <PassageGroupWithNotes
          verses={[
            { verseNumber: 12, text: "But to all who did receive him" },
            { verseNumber: 13, text: "who were born" },
          ]}
          passageNotes={[]}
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
          currentChapter={{ book: "John", chapter: 1 }}
          highlightsByVerse={new Map()}
          closedPassageGroups={[]}
          openVerseKeys={new Set()}
          editingNoteIds={new Set(["note-12" as never])}
          draftsForAnchor={[]}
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
            },
          ]}
          onRetargetEditNote={vi.fn()}
          onOpenPassageNotes={vi.fn()}
          onCloseVerseNotes={vi.fn()}
          onAddNote={vi.fn()}
          onOpenVerseNotes={vi.fn()}
          onEditNote={vi.fn()}
          onDelete={vi.fn().mockResolvedValue(undefined)}
          onSaveEdit={vi.fn().mockResolvedValue(undefined)}
          onSaveNew={vi.fn().mockResolvedValue(undefined)}
          onCancelEditor={vi.fn()}
          onEditorDirtyChange={vi.fn()}
          onEditorFocus={vi.fn()}
          onStartCreatingPassageNote={vi.fn()}
          onNoteDeleteCleanup={vi.fn()}
          onPassageBubbleMouseEnter={vi.fn()}
          onPassageBubbleMouseLeave={vi.fn()}
          onCollapse={vi.fn()}
        />
      </TooltipProvider>,
    );

    expect(screen.getByTestId("note-editor")).toBeInTheDocument();
    expect(screen.queryByText("v12")).not.toBeInTheDocument();
    expect(screen.getByText("v13")).toBeInTheDocument();
  });
});
