import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BIBLE_BOOKS, displayBookName } from "@/lib/bible-books";
import { getChapterVerseCount } from "@/lib/bible-verse-counts";
import {
  EMPTY_NOTE_BODY,
  type NoteBody,
  noteBodyToPlainText,
} from "@/lib/note-inline-content";
import { formatVerseRef } from "@/lib/verse-ref-utils";
import { InlineVerseEditor } from "./inline-verse-editor";

vi.mock("@/hooks/use-esv-reference", () => ({
  useDebouncedEsvReferenceValidation: () => ({
    status: "valid" as const,
    data: null,
  }),
}));

vi.mock("@/hooks/use-verse-link-navigation", () => ({
  useVerseLinkNavigation: () => vi.fn(),
}));

function placeCaretAt(node: Text, offset: number) {
  const selection = window.getSelection();
  if (!selection) {
    throw new Error("Selection API unavailable");
  }

  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretAtEnd(node: Text) {
  placeCaretAt(node, node.data.length);
}

function typeAtQuery(editor: HTMLElement, html: string, caretOffset?: number) {
  editor.innerHTML = html;
  const textNode = editor.firstChild;
  if (!(textNode instanceof Text)) {
    throw new Error("Expected text node");
  }
  placeCaretAt(textNode, caretOffset ?? textNode.data.length);
  act(() => {
    fireEvent.input(editor);
  });
}

function dismissSuggestions(editor: HTMLElement) {
  act(() => {
    fireEvent.keyDown(editor, { key: "Escape" });
    fireEvent.keyUp(editor);
  });
}

function moveCaret(editor: HTMLElement, offset: number) {
  const textNode = editor.firstChild;
  if (!(textNode instanceof Text)) {
    throw new Error("Expected text node");
  }
  placeCaretAt(textNode, offset);
}

const JOHN_3_16 = {
  book: "John",
  chapter: 3,
  startVerse: 16,
  endVerse: 16,
} as const;

const SINGLE_CHAPTER_BOOKS = BIBLE_BOOKS.filter(
  (book) => book.name === "Jude" || book.name === "2 John",
);

function singleChapterReadyQueries(): Array<[string, RegExp]> {
  const queries: Array<[string, RegExp]> = [];
  for (const book of SINGLE_CHAPTER_BOOKS) {
    const maxVerse = getChapterVerseCount(book.name, 1) ?? 0;
    const verses = [2, 10].filter((verse) => verse <= maxVerse);
    const ranges = [
      [1, 3],
      [9, 10],
    ].filter(([, end]) => end <= maxVerse);
    for (const verse of verses) {
      queries.push([
        `@${book.name} ${verse}`,
        new RegExp(
          `${formatVerseRef({
            book: book.name,
            chapter: 1,
            startVerse: verse,
            endVerse: verse,
          })} is ready to insert`,
          "i",
        ),
      ]);
    }
    for (const [start, end] of ranges) {
      queries.push([
        `@${book.name} ${start}-${end}`,
        new RegExp(
          `${formatVerseRef({
            book: book.name,
            chapter: 1,
            startVerse: start,
            endVerse: end,
          })} is ready to insert`,
          "i",
        ),
      ]);
    }
  }
  return queries;
}

function singleChapterPartialRangeQueries(): Array<[string, string]> {
  const queries: Array<[string, string]> = [];
  for (const book of SINGLE_CHAPTER_BOOKS) {
    const maxVerse = getChapterVerseCount(book.name, 1) ?? 0;
    for (const verse of [2, 10].filter((value) => value <= maxVerse)) {
      queries.push([
        `@${book.name} ${verse}-`,
        `Keep typing the end of the range for ${displayBookName(book.name)} ${verse}.`,
      ]);
    }
  }
  return queries;
}

describe("InlineVerseEditor", () => {
  it("does not place the caret when autoFocus is false", () => {
    const addRange = vi.spyOn(Selection.prototype, "addRange");

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 1, startVerse: 1, endVerse: 1 }}
        autoFocus={false}
        onChange={() => {}}
      />,
    );

    expect(addRange).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).not.toHaveFocus();
    addRange.mockRestore();
  });

  it("reads a browser-inserted line break between inline and block content", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "Line one<div>Line two</div>";
    act(() => {
      fireEvent.input(editor);
    });

    expect(noteBodyToPlainText(latestBody)).toBe("Line one\nLine two");
  });

  it("preserves consecutive explicit line breaks", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "Line one<br><br>Line two";
    act(() => {
      fireEvent.input(editor);
    });

    expect(noteBodyToPlainText(latestBody)).toBe("Line one\n\nLine two");
  });

  it("inserts a single line break on Enter when @ verse query is not active", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@John 3:16 and more";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });
    expect(noteBodyToPlainText(latestBody)).toBe("@John 3:16 and more\n");
  });

  it("inserts one line break when pressing Enter after a line of text", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "This is line 1";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(noteBodyToPlainText(latestBody)).toBe("This is line 1\n");
  });

  it("adds a layout sentinel break at end without duplicating stored line breaks", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "This is line 1";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(noteBodyToPlainText(latestBody)).toBe("This is line 1\n");
    const sentinelBreaks = editor.querySelectorAll(
      "br[data-note-break-sentinel='true']",
    );
    expect(sentinelBreaks.length).toBe(1);
  });

  it("still intercepts Enter for an active verse query", () => {
    const onChange = vi.fn();

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={onChange}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@John 3:16";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    const enterEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });

    let dispatchResult = true;
    act(() => {
      dispatchResult = editor.dispatchEvent(enterEvent);
    });
    expect(dispatchResult).toBe(false);
    expect(enterEvent.defaultPrevented).toBe(true);
  });

  it("inserts a chapter link when Enter is pressed on @John 3", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@John 3";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    expect(
      screen.getByRole("button", { name: /John 3 is ready to insert/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Insert chapter link")).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(latestBody.segments).toEqual([
      {
        type: "verseRef",
        label: "John 3",
        ref: {
          book: "John",
          chapter: 3,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
      },
      {
        type: "text",
        text: " ",
      },
    ]);
    expect(noteBodyToPlainText(latestBody)).toBe("John 3 ");
  });

  it("inserts a verse link when Enter is pressed on @Jude 2", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@Jude 2";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    expect(
      screen.getByRole("button", { name: /Jude 2 is ready to insert/i }),
    ).toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(latestBody.segments).toEqual([
      {
        type: "verseRef",
        label: "Jude 2",
        ref: {
          book: "Jude",
          chapter: 1,
          startVerse: 2,
          endVerse: 2,
        },
      },
      {
        type: "text",
        text: " ",
      },
    ]);
    expect(noteBodyToPlainText(latestBody)).toBe("Jude 2 ");
  });

  it("inserts a verse link when Enter is pressed on @Jude 1", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jude 1");

    expect(
      screen.getByRole("button", { name: /Jude 1 is ready to insert/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(latestBody.segments).toEqual([
      {
        type: "verseRef",
        label: "Jude 1",
        ref: {
          book: "Jude",
          chapter: 1,
          startVerse: 1,
          endVerse: 1,
        },
      },
      {
        type: "text",
        text: " ",
      },
    ]);
    expect(noteBodyToPlainText(latestBody)).toBe("Jude 1 ");
  });

  it("inserts a book-named chapter link when Enter is pressed on exact @Jude", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jude");

    expect(
      screen.getByRole("button", { name: /Jude is ready to insert/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(latestBody.segments).toEqual([
      {
        type: "verseRef",
        label: "Jude",
        ref: {
          book: "Jude",
          chapter: 1,
          startVerse: 1,
          endVerse: 1,
          scope: "chapter",
        },
      },
      {
        type: "text",
        text: " ",
      },
    ]);
    expect(noteBodyToPlainText(latestBody)).toBe("Jude ");
  });

  it("does not turn exact @John into a chapter link", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John");

    expect(screen.getAllByText("Complete book name").length).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: /John 1 is ready to insert/i }),
    ).not.toBeInTheDocument();
  });

  it("hints a verse number on a single-chapter chapter link", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jude");
    expect(
      screen.getByText(
        "Jude is ready to insert. Keep typing a verse number, like Jude 5.",
      ),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@Philemon");
    expect(
      screen.getByText(
        "Philemon is ready to insert. Keep typing a verse number, like Philemon 5.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps the colon-verse hint on a multi-chapter chapter link", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    expect(
      screen.getByText(
        "John 3 is ready to insert. Keep typing :verse for a specific verse.",
      ),
    ).toBeInTheDocument();
  });

  it.each([
    "@Jude 0",
    "@Philemon 0",
    "@Phlm 0",
    "@Obadiah 0",
    "@2 John 0",
    "@3 John 0",
    "@Jude 0-3",
    "@Jude 3-0",
    "@Jude 1:0",
    "@John 3:0",
    "@John 3:0-4",
    "@John 3:4-0",
  ])("says verses start at 1 for %s", (query) => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, query);
    expect(screen.getByText("Verses start at 1.")).toBeInTheDocument();
    expect(
      screen.getByText("Keep typing to correct the reference."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Keep refining/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/only has \d+ verses/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Choose a valid chapter to keep creating the link."),
    ).not.toBeInTheDocument();
  });

  it.each(["@Jude 5-3", "@John 3:5-3"])(
    "says the range is backwards for %s",
    (query) => {
      render(
        <InlineVerseEditor
          initialBody={EMPTY_NOTE_BODY}
          verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
          onChange={() => {}}
        />,
      );

      const editor = screen.getByRole("textbox");
      typeAtQuery(editor, query);
      expect(screen.getByText("That range is backwards.")).toBeInTheDocument();
      expect(
        screen.getByText("Keep typing to correct the reference."),
      ).toBeInTheDocument();
      expect(screen.queryByText(/Keep refining/)).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /ready to insert/i }),
      ).not.toBeInTheDocument();
    },
  );

  it.each([
    ["@Jude 1", /Jude 1 is ready to insert/i],
    ["@Jude 2-3", /Jude 2-3 is ready to insert/i],
    ["@John 3:16", /John 3:16 is ready to insert/i],
  ])("keeps a ready insert for %s", (query, readyName) => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, query);
    expect(screen.getByRole("button", { name: readyName })).toBeInTheDocument();
  });

  it("describes an invalid single-chapter Book N as a missing verse", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jude 26");
    expect(screen.getByText("Jude only has 25 verses.")).toBeInTheDocument();
    expect(
      screen.getByText("Keep typing to correct the reference."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Choose a valid chapter to keep creating the link."),
    ).not.toBeInTheDocument();

    typeAtQuery(editor, "@Jude 1-26");
    expect(screen.getByText("Jude only has 25 verses.")).toBeInTheDocument();

    typeAtQuery(editor, "@Philemon 26");
    expect(
      screen.getByText("Philemon only has 25 verses."),
    ).toBeInTheDocument();
  });

  it("keeps book plus chapter when a multi-chapter verse is out of range", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3:37");
    expect(screen.getByText("John 3 only has 36 verses.")).toBeInTheDocument();
  });

  it("keeps chapter errors for John 0 and an explicit Jude chapter", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 0");
    expect(screen.getByText("John has 21 chapters.")).toBeInTheDocument();
    expect(
      screen.getByText("Choose a valid chapter to keep creating the link."),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@Jude 2:1");
    expect(screen.getByText("Jude has 1 chapter.")).toBeInTheDocument();
    expect(
      screen.getByText("Choose a valid chapter to keep creating the link."),
    ).toBeInTheDocument();
  });

  it("keeps book-name completion for an inexact Jude prefix", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jud");

    expect(screen.getByText("Jude")).toBeInTheDocument();
    expect(screen.getByText("Judges")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
  });

  it.each(singleChapterReadyQueries())(
    "hides book suggestions once %s is a ready verse range",
    (html, readyName) => {
      render(
        <InlineVerseEditor
          initialBody={EMPTY_NOTE_BODY}
          verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
          onChange={() => {}}
        />,
      );

      const editor = screen.getByRole("textbox");
      typeAtQuery(editor, html);

      expect(
        screen.getByRole("button", { name: readyName }),
      ).toBeInTheDocument();
      expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();
    },
  );

  it("hides book suggestions after typing @Jude 2-3 one character at a time", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 1, startVerse: 1, endVerse: 1 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    const typed = "@Jude 2-3";
    let soFar = "";
    for (const character of typed) {
      soFar += character;
      typeAtQuery(editor, soFar);
    }

    expect(
      screen.getByRole("button", { name: /Jude 2-3 is ready to insert/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();
  });

  it.each(singleChapterPartialRangeQueries())(
    "keeps the verse popover open for %s without a book suggestion",
    (html, status) => {
      render(
        <InlineVerseEditor
          initialBody={EMPTY_NOTE_BODY}
          verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
          onChange={() => {}}
        />,
      );

      const editor = screen.getByRole("textbox");
      typeAtQuery(editor, html);

      expect(screen.getByText(status)).toBeInTheDocument();
      expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();
    },
  );

  it("drops 1: from one-chapter @-link hint lines", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Philemon 1:");
    expect(
      screen.getByText("Link Philemon, or keep typing a verse."),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@Philemon 1:3-");
    expect(
      screen.getByText("Keep typing the end of the range for Philemon 3."),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@Philemon 1:5");
    expect(
      screen.getByRole("button", {
        name: /Philemon 5 is ready to insert/i,
      }),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@John 1:5");
    expect(
      screen.getByRole("button", { name: /John 1:5 is ready to insert/i }),
    ).toBeInTheDocument();
  });

  it("still hides the popover for a multi-chapter Book N-M query", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@John 3-5";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Complete book name")).not.toBeInTheDocument();
  });

  it("inserts a verse link when the ready status is clicked", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    editor.innerHTML = "@John 3:16";
    const textNode = editor.firstChild;
    if (!(textNode instanceof Text)) {
      throw new Error("Expected text node");
    }
    placeCaretAtEnd(textNode);
    act(() => {
      fireEvent.input(editor);
    });

    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );

    expect(noteBodyToPlainText(latestBody)).toBe("John 3:16 ");
    expect(screen.queryByText("Insert verse link")).not.toBeInTheDocument();
  });

  it("opens passage suggestions after a space or at the start of the text", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    expect(
      screen.getByRole("button", { name: /John 3 is ready to insert/i }),
    ).toBeInTheDocument();

    typeAtQuery(editor, "See @John 3");
    expect(
      screen.getByRole("button", { name: /John 3 is ready to insert/i }),
    ).toBeInTheDocument();
  });

  it("opens passage suggestions after punctuation", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    for (const prefix of ["(", "[", "{", '"', "'", "-", "/"]) {
      typeAtQuery(editor, `${prefix}@John 3`);
      expect(
        screen.getByRole("button", { name: /John 3 is ready to insert/i }),
      ).toBeInTheDocument();
    }
  });

  it("does not open passage suggestions after a letter or number", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "name@");
    expect(screen.queryByText("Insert verse link")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();

    typeAtQuery(editor, "name@John 3");
    expect(screen.queryByText("Insert verse link")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
  });

  it("closes suggestions when ) is typed and leaves the ) in the text", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@Jude");
    expect(
      screen.getByRole("button", { name: /Jude is ready to insert/i }),
    ).toBeInTheDocument();

    typeAtQuery(editor, "@Jude)");
    expect(screen.queryByText("Insert verse link")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
    expect(editor.textContent).toContain("Jude)");
    expect(noteBodyToPlainText(latestBody)).toBe("@Jude)");
  });

  it("inserts a picked suggestion inside parentheses without a trailing space", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    const typed = "(@John 3:16)";
    typeAtQuery(editor, typed, typed.indexOf(")"));
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );

    expect(noteBodyToPlainText(latestBody)).toBe("(John 3:16)");
    expect(latestBody.segments).toEqual([
      { type: "text", text: "(" },
      {
        type: "verseRef",
        label: "John 3:16",
        ref: {
          book: "John",
          chapter: 3,
          startVerse: 16,
          endVerse: 16,
        },
      },
      { type: "text", text: ")" },
    ]);
  });

  it("inserts a picked suggestion with a trailing space at the end", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3:16");
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );

    expect(noteBodyToPlainText(latestBody)).toBe("John 3:16 ");
    expect(latestBody.segments).toEqual([
      {
        type: "verseRef",
        label: "John 3:16",
        ref: {
          book: "John",
          chapter: 3,
          startVerse: 16,
          endVerse: 16,
        },
      },
      { type: "text", text: " " },
    ]);
  });

  it("round-trips chapter pill scope through editor DOM", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;
    const initialBody: NoteBody = {
      version: 1,
      segments: [
        {
          type: "verseRef",
          label: "John 3",
          ref: {
            book: "John",
            chapter: 3,
            startVerse: 1,
            endVerse: 1,
            scope: "chapter",
          },
        },
      ],
    };

    render(
      <InlineVerseEditor
        initialBody={initialBody}
        verseRef={{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    const pill = editor.querySelector("[data-note-verse-pill='true']");
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute("data-scope")).toBe("chapter");
    expect(pill?.getAttribute("data-label")).toBe("John 3");

    act(() => {
      fireEvent.input(editor);
    });

    expect(latestBody.segments).toEqual(initialBody.segments);
  });

  it("closes suggestions on Escape without changing the text or cancelling the editor", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;
    const onCancel = vi.fn();

    render(
      <div
        onKeyDown={(event) => {
          if (event.key === "Escape") onCancel();
        }}
      >
        <InlineVerseEditor
          initialBody={EMPTY_NOTE_BODY}
          verseRef={JOHN_3_16}
          onChange={(body) => {
            latestBody = body;
          }}
        />
      </div>,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    expect(
      screen.getByRole("button", { name: /John 3 is ready to insert/i }),
    ).toBeInTheDocument();

    dismissSuggestions(editor);

    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
    expect(noteBodyToPlainText(latestBody)).toBe("@John 3");
    expect(editor.textContent).toContain("@John 3");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("reopens suggestions after Escape when typing still leaves a valid reference", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);
    typeAtQuery(editor, "@John 3:16");

    expect(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    ).toBeInTheDocument();
  });

  it("keeps suggestions closed after Escape when typing is not a valid reference", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);
    typeAtQuery(editor, "@John 3)");

    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
    expect(noteBodyToPlainText(latestBody)).toBe("@John 3)");
  });

  it("reopens suggestions after Escape when Backspace leaves a valid reference", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);
    typeAtQuery(editor, "@John ");

    expect(
      screen.getByText("Now type a chapter for John."),
    ).toBeInTheDocument();
  });

  it("lets Enter and arrow keys do their editor jobs after Escape", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);

    const arrowDown = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    const arrowUp = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      editor.dispatchEvent(arrowDown);
      editor.dispatchEvent(arrowUp);
    });
    expect(arrowDown.defaultPrevented).toBe(false);
    expect(arrowUp.defaultPrevented).toBe(false);

    act(() => {
      fireEvent.keyDown(editor, { key: "Enter" });
    });

    expect(noteBodyToPlainText(latestBody)).toBe("@John 3\n");
    expect(
      latestBody.segments.some((segment) => segment.type === "verseRef"),
    ).toBe(false);
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
  });

  it("opens suggestions for a new @ after Escape dismissed a different one", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);
    typeAtQuery(editor, "@John 3 @Luke");

    expect(screen.getByText("Luke")).toBeInTheDocument();
    expect(screen.getByText("Complete book name")).toBeInTheDocument();
  });

  it("picks a suggestion before a space without adding a second space", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "See @John 3:16 more", "See @John 3:16".length);
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );

    expect(noteBodyToPlainText(latestBody)).toBe("See John 3:16 more");
    expect(latestBody.segments).toEqual([
      { type: "text", text: "See " },
      {
        type: "verseRef",
        label: "John 3:16",
        ref: JOHN_3_16,
      },
      { type: "text", text: " more" },
    ]);
  });

  it("keeps today's pick spacing at the end, before a letter, and before )", () => {
    let latestBody: NoteBody = EMPTY_NOTE_BODY;

    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={(body) => {
          latestBody = body;
        }}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3:16");
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );
    expect(noteBodyToPlainText(latestBody)).toBe("John 3:16 ");

    typeAtQuery(editor, "See @John 3:16more", "See @John 3:16".length);
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );
    expect(noteBodyToPlainText(latestBody)).toBe("See John 3:16more");

    typeAtQuery(editor, "(@John 3:16)", "(@John 3:16".length);
    fireEvent.click(
      screen.getByRole("button", { name: /John 3:16 is ready to insert/i }),
    );
    expect(noteBodyToPlainText(latestBody)).toBe("(John 3:16)");
  });

  it("keeps suggestions closed after Escape when ArrowLeft or ArrowRight move the caret", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);

    act(() => {
      fireEvent.keyDown(editor, { key: "ArrowLeft" });
    });
    moveCaret(editor, "@John ".length);
    act(() => {
      fireEvent.keyUp(editor, { key: "ArrowLeft" });
    });
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(editor, { key: "ArrowRight" });
    });
    moveCaret(editor, "@John 3".length);
    act(() => {
      fireEvent.keyUp(editor, { key: "ArrowRight" });
    });
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
  });

  it("reopens suggestions after Escape, ArrowLeft, and typing a valid reference", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "@John 3");
    dismissSuggestions(editor);
    act(() => {
      fireEvent.keyDown(editor, { key: "ArrowLeft" });
    });
    moveCaret(editor, "@John ".length);
    act(() => {
      fireEvent.keyUp(editor, { key: "ArrowLeft" });
    });
    typeAtQuery(editor, "@John 13");

    expect(
      screen.getByRole("button", { name: /John 13 is ready to insert/i }),
    ).toBeInTheDocument();
  });

  it("keeps suggestions closed after Escape when clicking away and back", () => {
    render(
      <InlineVerseEditor
        initialBody={EMPTY_NOTE_BODY}
        verseRef={JOHN_3_16}
        onChange={() => {}}
      />,
    );

    const editor = screen.getByRole("textbox");
    typeAtQuery(editor, "Hello @John 3");
    dismissSuggestions(editor);

    moveCaret(editor, 0);
    act(() => {
      fireEvent.mouseUp(editor);
    });
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();

    moveCaret(editor, "Hello @John 3".length);
    act(() => {
      fireEvent.mouseUp(editor);
    });
    expect(
      screen.queryByRole("button", { name: /ready to insert/i }),
    ).not.toBeInTheDocument();
  });
});
