import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ChapterMemorizeState } from "@/lib/chapter-memorize";
import { convexMock } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";
import { api } from "../../../convex/_generated/api";
import { ChapterHeader, type ChapterMemorizeControl } from "./chapter-header";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("@/lib/use-tabs", () => ({
  useTabs: () => ({
    navigateActiveTab: vi.fn(),
  }),
}));

function renderHeader(
  overrides: Partial<ComponentProps<typeof ChapterHeader>> = {},
) {
  return render(
    <TooltipProvider delayDuration={0}>
      <ChapterHeader
        book="Mark"
        chapter={9}
        showSectionHeaders={false}
        onToggleSectionHeaders={vi.fn()}
        onChapterNotesClick={vi.fn()}
        {...overrides}
      />
    </TooltipProvider>,
  );
}

const getPassage = convexMock.action(api.esv.getPassage);

beforeEach(() => {
  sessionStorage.clear();
  getPassage.mockImplementation(({ query }) =>
    Promise.resolve(esvChapter(query, ["text"])),
  );
});

describe("ChapterHeader previous and next buttons", () => {
  it.each([
    ["Previous chapter (Mark 8)", "Mark 8"],
    ["Next chapter (Mark 10)", "Mark 10"],
  ])("prefetches when pointing at %s", async (name, query) => {
    const user = userEvent.setup();
    renderHeader();

    await user.hover(screen.getByRole("button", { name }));

    expect(await screen.findByRole("tooltip", { name })).toBeInTheDocument();
    expect(getPassage).toHaveBeenCalledExactlyOnceWith({ query });
  });
});

describe("ChapterHeader chapter-note button", () => {
  it.each([
    {
      state: "no notes",
      props: {},
      name: "Add a chapter note for Mark 9",
      tooltip: "Add a chapter note",
    },
    {
      state: "existing notes",
      props: { chapterScopedNoteCount: 2 },
      name: "Open chapter notes for Mark 9",
      tooltip: "Open chapter notes · 2",
    },
    {
      state: "a waiting draft",
      props: { hasChapterDraft: true },
      name: "Open chapter notes for Mark 9, unfinished draft",
      tooltip: "Open chapter notes · Unfinished draft",
    },
    {
      state: "open notes with a draft",
      props: {
        chapterScopedNoteCount: 3,
        hasChapterDraft: true,
        chapterNotesOpen: true,
      },
      name: "Close chapter notes for Mark 9, unfinished draft",
      tooltip: "Close chapter notes · 3 · Unfinished draft",
    },
  ])(
    "names and tooltips the button for $state",
    async ({ props, name, tooltip }) => {
      const user = userEvent.setup();
      renderHeader(props);

      const button = screen.getByRole("button", { name });
      await user.hover(button);
      expect(
        await screen.findByRole("tooltip", { name: tooltip }),
      ).toBeInTheDocument();
    },
  );

  it("shows no badge when there are no notes", () => {
    renderHeader();
    const button = screen.getByRole("button", {
      name: "Add a chapter note for Mark 9",
    });
    expect(button.querySelector("span[aria-hidden]")).toBeNull();
  });

  it("hides the count badge and draft ring from screen readers", () => {
    renderHeader({ chapterScopedNoteCount: 3, hasChapterDraft: true });
    const button = screen.getByRole("button", {
      name: "Open chapter notes for Mark 9, unfinished draft",
    });
    expect(within(button).getByText("3")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(button.querySelector("[data-chapter-draft-ring]")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("caps the badge at 9+ but keeps the real count in the tooltip", async () => {
    const user = userEvent.setup();
    renderHeader({ chapterScopedNoteCount: 12, chapterNotesOpen: true });

    const button = screen.getByRole("button", {
      name: "Close chapter notes for Mark 9",
    });
    expect(within(button).getByText("9+")).toBeInTheDocument();
    await user.hover(button);
    expect(
      await screen.findByRole("tooltip", { name: "Close chapter notes · 12" }),
    ).toBeInTheDocument();
  });
});

describe("ChapterHeader title and Headers switch", () => {
  it("exposes the full title tooltip for a long book name", async () => {
    const user = userEvent.setup();
    renderHeader({ book: "1 Thessalonians", chapter: 1 });

    const bookButton = screen.getByRole("button", {
      name: "Change book, currently 1 Thessalonians",
    });
    await user.hover(bookButton);
    expect(
      await screen.findByRole("tooltip", { name: /1 Thessalonians/ }),
    ).toBeInTheDocument();
  });

  it("shows the Headers tooltip on keyboard focus and links it to the switch", async () => {
    const user = userEvent.setup();
    renderHeader({ showSectionHeaders: false });

    const headersSwitch = screen.getByRole("switch", { name: /Headers/ });
    for (
      let step = 0;
      step < 8 && document.activeElement !== headersSwitch;
      step += 1
    ) {
      await user.tab();
    }

    expect(headersSwitch).toHaveFocus();
    const tooltip = await screen.findByRole("tooltip", {
      name: "Show editorial section headings",
    });
    expect(headersSwitch.getAttribute("aria-describedby")).toBe(tooltip.id);
  });

  it("toggles section headers from the switch", async () => {
    const user = userEvent.setup();
    const onToggleSectionHeaders = vi.fn();
    renderHeader({ onToggleSectionHeaders, showSectionHeaders: false });

    const headersSwitch = screen.getByRole("switch", { name: /Headers/ });
    expect(headersSwitch).toHaveAttribute("data-state", "unchecked");
    await user.click(headersSwitch);
    expect(onToggleSectionHeaders).toHaveBeenCalledOnce();
  });

  it("updates Headers tooltip copy when checked", async () => {
    const user = userEvent.setup();
    renderHeader({ showSectionHeaders: true });

    const checked = screen.getByRole("switch", { name: /Headers/ });
    await user.hover(screen.getByText("Headers"));
    expect(
      await screen.findByRole("tooltip", {
        name: "Hide editorial section headings",
      }),
    ).toBeInTheDocument();
    expect(checked).toHaveAttribute("data-state", "checked");
  });
});

describe("ChapterHeader Memorize button", () => {
  function memorizeControl(
    state: ChapterMemorizeState,
  ): ChapterMemorizeControl {
    return { state, onMemorize: vi.fn(), onOpenPack: vi.fn() };
  }

  it("opens the Memorize sheet when not yet memorizing", async () => {
    const user = userEvent.setup();
    const memorize = memorizeControl({ kind: "memorize", title: "Psalm 1" });
    renderHeader({ book: "Psalms", chapter: 1, memorize });

    const button = screen.getByRole("button", { name: "Memorize Psalm 1" });
    expect(button).toHaveAttribute("data-tour-id", "chapter-memorize");
    expect(button.querySelector("[data-memorize-mark]")).toBeNull();

    await user.hover(button);
    expect(
      await screen.findByRole("tooltip", { name: "Memorize Psalm 1" }),
    ).toBeInTheDocument();

    await user.click(button);
    expect(memorize.onMemorize).toHaveBeenCalledWith(button);
    expect(memorize.onOpenPack).not.toHaveBeenCalled();
  });

  it.each<{
    label: string;
    state: ChapterMemorizeState;
    book: string;
    chapter: number;
    name: string | RegExp;
    mark: "progress" | "done";
    packId: string;
  }>([
    {
      label: "memorizing",
      state: {
        kind: "memorizing",
        title: "Psalm 1",
        packId: "pack_1",
        learnedVerses: 2,
        totalVerses: 6,
      },
      book: "Psalms",
      chapter: 1,
      name: "Memorizing, 2 of 6 learned, Psalm 1",
      mark: "progress",
      packId: "pack_1",
    },
    {
      label: "memorized",
      state: { kind: "memorized", title: "Psalm 1", packId: "pack_1" },
      book: "Psalms",
      chapter: 1,
      name: "Memorized, Psalm 1",
      mark: "done",
      packId: "pack_1",
    },
    {
      label: "part of a larger pack",
      state: {
        kind: "partOf",
        title: "Sermon on the Mount",
        packId: "pack_sm",
        memorized: false,
        learnedVerses: 4,
        totalVerses: 111,
      },
      book: "Matthew",
      chapter: 6,
      name: /^Part of Sermon on the Mount/,
      mark: "progress",
      packId: "pack_sm",
    },
  ])(
    "opens the pack, not the sheet, when $label",
    async ({ state, book, chapter, name, mark, packId }) => {
      const user = userEvent.setup();
      const memorize = memorizeControl(state);
      renderHeader({ book, chapter, memorize });

      const button = screen.getByRole("button", { name });
      expect(
        button.querySelector(`[data-memorize-mark="${mark}"]`),
      ).toHaveAttribute("aria-hidden", "true");
      await user.click(button);
      expect(memorize.onOpenPack).toHaveBeenCalledWith(packId);
      expect(memorize.onMemorize).not.toHaveBeenCalled();
    },
  );

  it("is absent without a memorize control", () => {
    renderHeader({ book: "Psalms", chapter: 1, memorize: null });
    expect(
      document.querySelector('[data-tour-id="chapter-memorize"]'),
    ).toBeNull();
  });
});
