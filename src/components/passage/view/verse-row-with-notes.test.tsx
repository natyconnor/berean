import type { ComponentProps } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VerseRowWithNotes } from "./verse-row-with-notes";
import type { HighlightRange } from "@/lib/highlight-utils";
import type { Id } from "../../../../convex/_generated/dataModel";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { VerseRef } from "@/lib/verse-ref-utils";
import { createPlainTextNoteBody } from "@/lib/note-inline-content";
import type { PersistableDraft } from "@/lib/note-draft";
import type { NoteWithRef } from "@/components/notes/model/note-model";

vi.mock("@/lib/tag-color-styles", () => ({
  useStarterTagBadgeStyle: () => () => undefined,
}));

vi.mock("@/components/notes/note-editor", () => ({
  NoteEditor: ({
    onRetargetVerse,
    verseRef,
    initialContent,
    onCancel,
  }: {
    onRetargetVerse?: (
      nextRef: VerseRef,
      snapshot: { body: string; tags: string[] },
    ) => void;
    verseRef: VerseRef;
    initialContent?: string;
    onCancel: () => void;
  }) => (
    <div
      data-testid="note-editor"
      data-has-retarget={onRetargetVerse ? "yes" : "no"}
      data-initial={initialContent ?? ""}
      data-start={verseRef.startVerse}
      data-end={verseRef.endVerse}
    >
      <button type="button" onClick={onCancel}>
        Cancel draft
      </button>
      {onRetargetVerse ? (
        <button
          type="button"
          onClick={() =>
            onRetargetVerse(
              { ...verseRef, endVerse: verseRef.endVerse + 1 },
              { body: initialContent ?? "kept", tags: [] },
            )
          }
        >
          Nudge draft
        </button>
      ) : null}
    </div>
  ),
}));

const VERSE_TEXT = "In the beginning";

const HIGHLIGHTS: HighlightRange[] = [
  {
    highlightId: "hl_1",
    startOffset: 0,
    endOffset: VERSE_TEXT.length,
    color: "yellow",
    createdAt: 1,
  },
];

/** No `retargetNewDraft` or `retargetEditNote`; tests add the one they need. */
function defaultActions() {
  return {
    handleAddNote: vi.fn(),
    handleVerseMouseDown: vi.fn(),
    handleMouseEnter: vi.fn(),
    handleSingleBubbleMouseEnter: vi.fn(),
    handleSingleBubbleMouseLeave: vi.fn(),
    handlePassageBubbleMouseEnter: vi.fn(),
    handlePassageBubbleMouseLeave: vi.fn(),
    openVerseNotes: vi.fn(),
    closeVerseNotes: vi.fn(),
    openPassageNotes: vi.fn(),
    closePassageNotes: vi.fn(),
    startEditingNote: vi.fn(),
    handleDelete: vi.fn().mockResolvedValue(undefined),
    handleSaveEdit: vi.fn().mockResolvedValue(undefined),
    handleSaveNew: vi.fn().mockResolvedValue(undefined),
    cancelEditor: vi.fn(),
    notifyEditorDirty: vi.fn(),
    handleEditorFocus: vi.fn(),
    startCreatingPassageNote: vi.fn(),
    handleNoteDeleteCleanup: vi.fn(),
    handleCreateHighlight: vi.fn(),
    handleDeleteHighlight: vi.fn(),
    handleRecolorHighlight: vi.fn(),
    handleSavedPassageHoverEnter: vi.fn(),
    handleSavedPassageHoverLeave: vi.fn(),
    handleToggleSaved: vi.fn(),
  };
}

function defaultProps() {
  return {
    verseNumber: 1,
    text: VERSE_TEXT,
    selectedVerses: new Set<number>(),
    isInSelectionRange: false,
    isPassageSelection: false,
    singleNotes: [] as never[],
    passageNotes: [] as never[],
    passageAnchor: undefined,
    isPassageRangeActive: false,
    isNoteBubbleHovered: false,
    openVerseKeys: new Set<number>(),
    openPassageKeys: new Set<number>(),
    draftsForThisAnchor: [] as never[],
    editingNoteIds: new Set<Id<"notes">>(),
    highlights: HIGHLIGHTS,
    actions: defaultActions(),
  };
}

function getExpandedMark(container: HTMLElement): HTMLElement {
  const mark = container.querySelector('span[aria-hidden="false"] mark');
  if (!mark) throw new Error("Could not find mark in expanded verse text");
  return mark as HTMLElement;
}

function clickMark(mark: HTMLElement) {
  fireEvent.pointerDown(mark, { clientX: 10, clientY: 10 });
  fireEvent.pointerUp(mark, { clientX: 10, clientY: 10 });
}

function renderVerseRow(props: ComponentProps<typeof VerseRowWithNotes>) {
  return render(
    <TooltipProvider>
      <VerseRowWithNotes {...props} />
    </TooltipProvider>,
  );
}

describe("VerseRowWithNotes – copying text", () => {
  it.each([true, false])(
    "keeps the hidden copy of the verse out of a selection (expanded: %s)",
    (expanded) => {
      const props = defaultProps();
      if (expanded) props.openVerseKeys = new Set([1]);
      renderVerseRow(props);

      const copies = screen.getAllByText(VERSE_TEXT, { selector: "mark" });
      expect(copies).toHaveLength(2);
      for (const copy of copies) {
        const layer = copy.closest("[aria-hidden]");
        expect(layer?.classList.contains("select-none")).toBe(
          layer?.getAttribute("aria-hidden") === "true",
        );
      }
    },
  );
});

describe("VerseRowWithNotes – highlight interaction", () => {
  it("keeps highlighted verse text readable in dark mode", () => {
    const props = defaultProps();
    props.openVerseKeys = new Set([1]);
    const { container } = renderVerseRow(props);

    expect(getExpandedMark(container)).toHaveClass(
      "text-foreground",
      "dark:bg-yellow-400/30",
    );
  });

  it("opens the popover when clicking a highlight in an expanded verse", () => {
    const props = defaultProps();
    props.openVerseKeys = new Set([1]);
    const { container } = renderVerseRow(props);

    clickMark(getExpandedMark(container));

    expect(screen.getByTitle("Change to Green")).toBeInTheDocument();
    expect(screen.getByTitle("Remove highlight")).toBeInTheDocument();
  });

  it("invokes the recolor callback and closes the popover on color selection", async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    props.openVerseKeys = new Set([1]);
    const { container } = renderVerseRow(props);

    clickMark(getExpandedMark(container));
    await user.click(screen.getByTitle("Change to Green"));

    expect(props.actions.handleRecolorHighlight).toHaveBeenCalledWith(
      "hl_1",
      "green",
    );
  });

  it("invokes the delete callback and closes the popover on delete", async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    props.openVerseKeys = new Set([1]);
    const { container } = renderVerseRow(props);

    clickMark(getExpandedMark(container));
    await user.click(screen.getByTitle("Remove highlight"));

    expect(props.actions.handleDeleteHighlight).toHaveBeenCalledWith("hl_1");
  });

  it("supports keyboard activation on popover buttons", async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    props.openVerseKeys = new Set([1]);
    const { container } = renderVerseRow(props);

    clickMark(getExpandedMark(container));

    screen.getByTitle("Change to Yellow").focus();
    await user.keyboard("{Enter}");

    expect(props.actions.handleRecolorHighlight).toHaveBeenCalledWith(
      "hl_1",
      "yellow",
    );
  });

  it("does not open the popover when clicking a collapsed verse with a highlight", () => {
    const props = defaultProps();
    const { container } = renderVerseRow(props);

    const row = container.querySelector('[data-verse-number="1"]')!;
    fireEvent.mouseDown(row);

    expect(props.actions.handleVerseMouseDown).toHaveBeenCalledWith(1);
    expect(screen.queryByTitle("Change to Green")).not.toBeInTheDocument();
  });

  it.each([
    { name: "a right-click", platform: "Win32", init: { button: 2 } },
    { name: "a middle-click", platform: "Win32", init: { button: 1 } },
    {
      name: "a Control-click on a Mac",
      platform: "MacIntel",
      init: { button: 0, ctrlKey: true },
    },
  ])("doesn't select a verse on $name", ({ platform, init }) => {
    const spy = vi
      .spyOn(navigator, "platform", "get")
      .mockReturnValue(platform);
    const props = defaultProps();
    const { container } = renderVerseRow(props);

    fireEvent.mouseDown(
      container.querySelector('[data-verse-number="1"]')!,
      init,
    );

    expect(props.actions.handleVerseMouseDown).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("VerseRowWithNotes – mid-verse headings", () => {
  const FIRST = "Then Nathan went to his house.";
  const SECOND = "  And the LORD afflicted the child, and he became sick.";
  const VERSE = `${FIRST}\n\n${SECOND}`;

  function midVerseProps() {
    const props = defaultProps();
    props.text = VERSE;
    props.highlights = [];
    return {
      ...props,
      midHeadings: [
        { text: "David’s Child Dies", offset: VERSE.indexOf(SECOND) },
      ],
    };
  }

  it("renders the heading between the sentences it interrupts", () => {
    const { container } = renderVerseRow(midVerseProps());

    const verseText = container.querySelector('span[aria-hidden="false"]')!;
    const heading = verseText.querySelector("[data-verse-aside]")!;

    expect(heading).toHaveTextContent("David’s Child Dies");
    expect(heading.nextSibling).toHaveTextContent(SECOND.trim());
    // The paragraph break stays in the DOM, hidden, so highlight offsets still
    // line up with the verse text.
    const brk = heading.previousSibling as HTMLElement;
    expect(brk).toHaveClass("hidden");
    expect(brk.textContent).toBe("\n\n");
    expect(verseText.textContent).toBe(
      `${FIRST}\n\nDavid’s Child Dies${SECOND}`,
    );
  });

  it("keeps the paragraph break when section headers are hidden", () => {
    const { container } = renderVerseRow({
      ...midVerseProps(),
      midHeadings: undefined,
    });

    expect(container.querySelector("[data-verse-aside]")).toBeNull();
    expect(
      container.querySelector('span[aria-hidden="false"]')!.textContent,
    ).toBe(VERSE);
  });

  it("renders mid-verse speaker labels distinctly from section titles", () => {
    const { container } = renderVerseRow({
      ...midVerseProps(),
      midHeadings: [
        { text: "Others", offset: VERSE.indexOf(SECOND), variant: "sub" },
      ],
    });

    const label = container.querySelector("[data-verse-aside]")!;
    expect(label).toHaveTextContent("Others");
    expect(label.className).toContain("font-sans");
  });
});

describe("VerseRowWithNotes – draft retarget", () => {
  it("passes onRetargetVerse and restores a snapshot for a new draft", async () => {
    const user = userEvent.setup();
    const actions = { ...defaultActions(), retargetNewDraft: vi.fn() };
    renderVerseRow({
      ...defaultProps(),
      actions,
      retargetingEditorKey: "new:16:16",
      draftsForThisAnchor: [
        {
          editorKey: "new:16:16",
          verseRef: {
            book: "John",
            chapter: 1,
            startVerse: 16,
            endVerse: 17,
          },
          snapshot: { body: "kept", tags: ["hope"] },
        },
      ],
    });

    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-initial",
      "kept",
    );
    expect(document.querySelector("[data-draft-layout-id]")).toHaveAttribute(
      "data-draft-layout-id",
      "draft-new:16:16",
    );

    await user.click(screen.getByRole("button", { name: "Nudge draft" }));
    expect(actions.retargetNewDraft).toHaveBeenCalledWith(
      "new:16:16",
      {
        book: "John",
        chapter: 1,
        startVerse: 16,
        endVerse: 18,
      },
      { body: "kept", tags: [] },
    );

    await user.click(screen.getByRole("button", { name: "Cancel draft" }));
    expect(actions.cancelEditor).toHaveBeenCalledWith("new:16:16");
  });

  it("does not pass onRetargetVerse when the parent does not", () => {
    renderVerseRow({
      ...defaultProps(),
      draftsForThisAnchor: [
        {
          editorKey: "new:1:1",
          verseRef: {
            book: "John",
            chapter: 1,
            startVerse: 1,
            endVerse: 1,
          },
        },
      ],
    });

    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "no",
    );
  });

  it("passes onRetargetVerse for a saved single-verse note being edited", () => {
    const noteId = "note-1" as Id<"notes">;
    const verseRef = {
      book: "John",
      chapter: 1,
      startVerse: 1,
      endVerse: 1,
    };
    renderVerseRow({
      ...defaultProps(),
      openVerseKeys: new Set([1]),
      editingNoteIds: new Set([noteId]),
      actions: { ...defaultActions(), retargetEditNote: vi.fn() },
      savedEditOverrides: new Map([[noteId, { verseRef, rangeDirty: false }]]),
      singleNotes: [
        {
          noteId,
          content: "Saved",
          tags: [],
          verseRef,
          createdAt: 1,
        },
      ],
    });

    expect(screen.getByTestId("note-editor")).toHaveAttribute(
      "data-has-retarget",
      "yes",
    );
  });

  it("hides the saved single bubble when that note is retargeted to a range", () => {
    const noteId = "note-12" as Id<"notes">;
    const originalRef = {
      book: "John",
      chapter: 1,
      startVerse: 12,
      endVerse: 12,
    };
    const nextRef = { ...originalRef, endVerse: 13 };
    renderVerseRow({
      ...defaultProps(),
      verseNumber: 12,
      text: "But to all who did receive him",
      editingNoteIds: new Set([noteId]),
      actions: { ...defaultActions(), retargetEditNote: vi.fn() },
      savedEditOverrides: new Map([
        [noteId, { verseRef: nextRef, rangeDirty: true }],
      ]),
      singleNotes: [
        {
          noteId,
          content: "Children of God",
          tags: [],
          verseRef: originalRef,
          createdAt: 1,
        },
      ],
      editComposersForThisAnchor: [
        {
          noteId,
          editorKey: "edit:note-12",
          verseRef: nextRef,
          originalVerseRef: originalRef,
          snapshot: { body: "Children of God", tags: [] },
        },
      ],
    });

    expect(screen.getByTestId("note-editor")).toBeInTheDocument();
    expect(screen.queryByText("New note")).not.toBeInTheDocument();
    expect(screen.queryByText("Collapse")).not.toBeInTheDocument();
  });
});

describe("VerseRowWithNotes – add-note name", () => {
  it("names the add-note button for its verse and matches the tooltip", async () => {
    const user = userEvent.setup();
    const props = defaultProps();
    render(
      <TooltipProvider delayDuration={0}>
        <VerseRowWithNotes
          {...props}
          verseNumber={5}
          currentChapter={{ book: "John", chapter: 1 }}
        />
      </TooltipProvider>,
    );

    const button = screen.getByRole("button", {
      name: "Add a note to John 1:5",
    });
    await user.hover(button);
    expect(
      await screen.findByRole("tooltip", { name: "Add a note to John 1:5" }),
    ).toBeInTheDocument();

    await user.click(button);
    expect(props.actions.handleAddNote).toHaveBeenCalledWith(5);
  });

  it("uses the reader-facing psalm name", () => {
    renderVerseRow({
      ...defaultProps(),
      verseNumber: 1,
      currentChapter: { book: "Psalms", chapter: 23 },
    });

    expect(
      screen.getByRole("button", { name: "Add a note to Psalm 23:1" }),
    ).toBeInTheDocument();
  });

  it("still names the add-note button when the chapter is unknown", () => {
    renderVerseRow(defaultProps());

    expect(
      screen.getByRole("button", { name: "Add a note" }),
    ).toBeInTheDocument();
  });
});

describe("VerseRowWithNotes – clicking a filled heart", () => {
  function renderHeart(
    stopsMemorizing: boolean,
    onOfferChoices?: (anchor: HTMLElement, unheart: () => void) => void,
  ) {
    const onToggle = vi.fn();
    const props = defaultProps();
    renderVerseRow({
      ...props,
      verseNumber: 5,
      currentChapter: { book: "Psalms", chapter: 1 },
      passageHeart: {
        filled: true,
        onToggle,
        stopsMemorizing,
        reference: "Psalm 1:5",
        onOfferChoices,
      },
    });
    return { onToggle, onMouseDown: props.actions.handleVerseMouseDown };
  }

  it("offers Memorize or Unheart, and unhearts only when asked", async () => {
    const user = userEvent.setup();
    const onOfferChoices = vi.fn();
    const { onToggle, onMouseDown } = renderHeart(false, onOfferChoices);

    const heart = screen.getByRole("button", {
      name: "Memorize or unheart",
    });
    await user.click(heart);
    expect(onOfferChoices).toHaveBeenCalledWith(heart, expect.any(Function));
    expect(onToggle).not.toHaveBeenCalled();
    expect(onMouseDown).not.toHaveBeenCalled();
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    const [, unheart] = onOfferChoices.mock.calls[0] as [
      HTMLElement,
      () => void,
    ];
    act(() => unheart());
    expect(onToggle).toHaveBeenCalledWith(heart);
    expect(heart).toHaveAttribute("aria-pressed", "false");
  });

  it("unhearts right away when it offers no choices", async () => {
    const user = userEvent.setup();
    const { onToggle } = renderHeart(false);

    const heart = screen.getByRole("button", {
      name: "Unheart",
    });
    await user.click(heart);
    expect(onToggle).toHaveBeenCalledWith(heart);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("asks first when unhearting stops memorizing, and Keep changes nothing", async () => {
    const user = userEvent.setup();
    const onOfferChoices = vi.fn();
    const { onToggle, onMouseDown } = renderHeart(true, onOfferChoices);

    const heart = screen.getByRole("button", {
      name: "Unheart",
    });
    await user.click(heart);
    const dialog = screen.getByRole("alertdialog", {
      name: "Unheart Psalm 1:5?",
    });
    expect(dialog).toHaveTextContent("Unhearting also stops memorizing it.");

    await user.click(screen.getByRole("button", { name: "Keep" }));
    expect(onToggle).not.toHaveBeenCalled();
    expect(onMouseDown).not.toHaveBeenCalled();
    expect(heart).toHaveAttribute("aria-pressed", "true");

    await user.click(heart);
    await user.click(screen.getByRole("button", { name: "Unheart and stop" }));
    expect(onToggle).toHaveBeenCalledWith(heart);
    expect(onOfferChoices).not.toHaveBeenCalled();
    expect(onMouseDown).not.toHaveBeenCalled();
    expect(heart).toHaveAttribute("aria-pressed", "false");
  });
});

describe("VerseRowWithNotes – verse heart tooltip", () => {
  function renderHeartRow(
    passageHeart: NonNullable<
      ComponentProps<typeof VerseRowWithNotes>["passageHeart"]
    >,
    verseNumber = 5,
  ) {
    return render(
      <TooltipProvider delayDuration={0}>
        <VerseRowWithNotes
          {...defaultProps()}
          verseNumber={verseNumber}
          currentChapter={{ book: "Psalms", chapter: 1 }}
          passageHeart={passageHeart}
        />
      </TooltipProvider>,
    );
  }

  it("shows Heart Verse on hover and on Tab, and keeps aria-pressed", async () => {
    const user = userEvent.setup();
    renderHeartRow({ filled: false, onToggle: vi.fn() });

    const heart = screen.getByRole("button", { name: "Heart Verse" });
    expect(heart).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.hover(heart);
    expect(
      await screen.findByRole("tooltip", { name: "Heart Verse" }),
    ).toBeInTheDocument();

    await user.unhover(heart);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    for (
      let step = 0;
      step < 8 && document.activeElement !== heart;
      step += 1
    ) {
      await user.tab();
    }
    expect(heart).toHaveFocus();
    expect(
      await screen.findByRole("tooltip", { name: "Heart Verse" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(heart).toHaveFocus();
  });

  it("stays closed while the unheart confirm is open", async () => {
    const user = userEvent.setup();
    renderHeartRow({
      filled: true,
      onToggle: vi.fn(),
      stopsMemorizing: true,
      reference: "Psalm 1:5",
    });

    const heart = screen.getByRole("button", { name: "Unheart" });
    await user.hover(heart);
    expect(
      await screen.findByRole("tooltip", { name: "Unheart" }),
    ).toBeInTheDocument();

    await user.click(heart);
    expect(
      screen.getByRole("alertdialog", { name: "Unheart Psalm 1:5?" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.hover(heart);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("stays closed while the heart burst is playing", async () => {
    const user = userEvent.setup();
    renderHeartRow({ filled: false, onToggle: vi.fn() });

    const heart = screen.getByRole("button", { name: "Heart Verse" });
    await user.click(heart);

    expect(heart).toBeDisabled();
    expect(heart).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    await user.hover(heart);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("stays closed while this heart's memorize popover is open", async () => {
    const user = userEvent.setup();
    renderHeartRow({ filled: false, onToggle: vi.fn(), nudgeOpen: true });

    await user.hover(screen.getByRole("button", { name: "Heart Verse" }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});

describe("VerseRowWithNotes – memorizing stops while its confirm is open", () => {
  it.each([
    ["verse heart", "Unheart"],
    ["range pill", /Hearted passage: verses 5–6/],
  ])("drops the %s's confirm for good", async (_control, name) => {
    const user = userEvent.setup();
    const props = defaultProps();
    const row = (stopsMemorizing: boolean) => (
      <TooltipProvider>
        <VerseRowWithNotes
          {...props}
          verseNumber={5}
          currentChapter={{ book: "Psalms", chapter: 1 }}
          passageHeart={{ filled: true, onToggle: vi.fn(), stopsMemorizing }}
          savedPassagesAtAnchor={[
            { startVerse: 5, endVerse: 6, stopsMemorizing },
          ]}
        />
      </TooltipProvider>
    );
    const { rerender } = render(row(true));
    await user.click(screen.getByRole("button", { name }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    rerender(row(false));
    rerender(row(true));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});

describe("VerseRowWithNotes – range pill", () => {
  function renderPill(
    span: NonNullable<
      ComponentProps<typeof VerseRowWithNotes>["savedPassagesAtAnchor"]
    >[number],
  ) {
    const props = defaultProps();
    renderVerseRow({
      ...props,
      verseNumber: 5,
      currentChapter: { book: "Psalms", chapter: 1 },
      savedPassagesAtAnchor: [span],
    });
    return {
      onToggleSavedPassage: props.actions.handleToggleSaved,
      pill: screen.getByRole("button", { name: /Hearted passage: verses 5–6/ }),
    };
  }

  it("offers Memorize or Unheart, anchored to the pill", async () => {
    const user = userEvent.setup();
    const onOfferChoices = vi.fn();
    const { onToggleSavedPassage, pill } = renderPill({
      startVerse: 5,
      endVerse: 6,
      onOfferChoices,
    });

    expect(pill).toHaveAccessibleName(
      "Hearted passage: verses 5–6. Memorize or unheart",
    );
    await user.click(pill);
    expect(onOfferChoices).toHaveBeenCalledWith(pill);
    expect(onToggleSavedPassage).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("unhearts right away when it offers no choices", async () => {
    const user = userEvent.setup();
    const { onToggleSavedPassage, pill } = renderPill({
      startVerse: 5,
      endVerse: 6,
    });

    await user.click(pill);
    expect(onToggleSavedPassage).toHaveBeenCalledWith(5, 6);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks the memorizing confirm when unhearting stops memorizing", async () => {
    const user = userEvent.setup();
    const onOfferChoices = vi.fn();
    const { onToggleSavedPassage, pill } = renderPill({
      startVerse: 5,
      endVerse: 6,
      stopsMemorizing: true,
      onOfferChoices,
    });

    await user.click(pill);
    expect(
      screen.getByRole("alertdialog", { name: "Unheart Psalm 1:5–6?" }),
    ).toBeInTheDocument();
    expect(onOfferChoices).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep" }));
    expect(onToggleSavedPassage).not.toHaveBeenCalled();

    await user.click(pill);
    await user.click(screen.getByRole("button", { name: "Unheart and stop" }));
    expect(onToggleSavedPassage).toHaveBeenCalledWith(5, 6);
  });
});

const GENESIS_1: VerseRef = {
  book: "Genesis",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

function chapterDraft(
  overrides: Partial<PersistableDraft> & { clientKey: string },
): PersistableDraft {
  const body = overrides.body ?? createPlainTextNoteBody("unfinished");
  return {
    content: "unfinished",
    tags: [],
    verseRef: GENESIS_1,
    updatedAt: 1,
    ...overrides,
    body,
  };
}

const SAVED_NOTE: NoteWithRef = {
  noteId: "note-1" as Id<"notes">,
  content: "saved text on the verse",
  tags: [],
  verseRef: GENESIS_1,
  createdAt: 1,
};

describe("VerseRowWithNotes – draft rings", () => {
  it("shows a verse ring when a draft exists for that verse", () => {
    renderVerseRow({
      ...defaultProps(),
      drafts: [chapterDraft({ clientKey: "new/Genesis/1/a" })],
    });

    expect(screen.getByText("Unfinished draft")).toBeInTheDocument();
    const ring = document.querySelector("span.border-primary.rounded-full");
    expect(ring).not.toBeNull();
    expect(ring).toHaveClass("h-1.5", "w-1.5", "border-[1.5px]");
  });

  it("shows a range ring on a verse covered by a range draft", () => {
    renderVerseRow({
      ...defaultProps(),
      verseNumber: 3,
      drafts: [
        chapterDraft({
          clientKey: "new/Genesis/1/range",
          verseRef: { book: "Genesis", chapter: 1, startVerse: 2, endVerse: 4 },
        }),
      ],
    });

    expect(screen.getByText("Unfinished draft")).toBeInTheDocument();
    expect(
      document.querySelector("span.border-amber-500.rounded-full"),
    ).not.toBeNull();
  });

  it("keeps the saved note's text and adds the ring for an edit draft", () => {
    renderVerseRow({
      ...defaultProps(),
      singleNotes: [SAVED_NOTE],
      drafts: [
        chapterDraft({
          clientKey: "edit/note-1",
          noteId: "note-1",
          content: "newer draft text",
          body: createPlainTextNoteBody("newer draft text"),
        }),
      ],
    });

    expect(screen.getByText("saved text on the verse")).toBeInTheDocument();
    expect(screen.queryByText("newer draft text")).not.toBeInTheDocument();
    expect(screen.getByText("Unfinished draft")).toBeInTheDocument();
    expect(document.querySelector(".cl-ember-single")).not.toBeNull();
  });

  it("puts Edit draft on the pencil of a note with an edit draft", () => {
    renderVerseRow({
      ...defaultProps(),
      openVerseKeys: new Set([1]),
      singleNotes: [SAVED_NOTE],
      drafts: [chapterDraft({ clientKey: "edit/note-1", noteId: "note-1" })],
    });

    expect(
      screen.getByRole("button", { name: "Edit draft" }),
    ).toBeInTheDocument();
  });
});

describe("VerseRowWithNotes – open state", () => {
  it("shows an opened group with its New note and Collapse bar", () => {
    renderVerseRow({
      ...defaultProps(),
      openVerseKeys: new Set([1]),
      singleNotes: [SAVED_NOTE],
    });

    expect(
      screen.getByRole("button", { name: /New note/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Collapse/ }),
    ).toBeInTheDocument();
  });

  it("marks its row with the verse, where a drag-open starts", () => {
    const { container } = renderVerseRow({
      ...defaultProps(),
      verseNumber: 7,
      singleNotes: [SAVED_NOTE],
    });

    expect(container.querySelector('[data-verse-row="7"]')).not.toBeNull();
  });
});
