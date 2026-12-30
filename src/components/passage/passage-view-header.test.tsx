import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ChapterMemorizeControl } from "@/components/bible/chapter-header";
import { PassageViewHeader } from "./passage-view-header";

vi.mock("@/components/bible/chapter-header", () => ({
  ChapterHeader: ({
    memorize,
  }: {
    memorize?: ChapterMemorizeControl | null;
  }) =>
    memorize ? (
      <button type="button">Memorize {memorize.state.title}</button>
    ) : null,
}));

const baseProps = {
  book: "Mark",
  chapter: 9,
  isScrolled: false,
  passageGridClass: "grid-cols-2",
  headerInnerClass: "",
  hasAnyNotes: false,
  chapterNotesCount: 0,
  maxNotesPerVerse: 0,
  onToggleExpandAllNotes: vi.fn(),
  onToggleSectionHeaders: vi.fn(),
  showSectionHeaders: false,
  areAllNotesExpanded: false,
};

function renderHeader(
  overrides: Partial<ComponentProps<typeof PassageViewHeader>> = {},
) {
  return render(
    <TooltipProvider delayDuration={0}>
      <PassageViewHeader {...baseProps} {...overrides} />
    </TooltipProvider>,
  );
}

describe("PassageViewHeader Memorize button", () => {
  it.each([
    ["by default", {}],
    [
      "with every note expanded",
      { areAllNotesExpanded: true, hasAnyNotes: true },
    ],
  ])("stays in the header %s", (_, props) => {
    renderHeader({
      ...props,
      memorize: {
        state: { kind: "memorize", title: "Mark 9" },
        onMemorize: vi.fn(),
        onOpenPack: vi.fn(),
      },
    });
    expect(
      screen.getByRole("button", { name: "Memorize Mark 9" }),
    ).toBeInTheDocument();
  });
});

describe("PassageViewHeader Expand all button", () => {
  it("is an action button that always shows and flips to Collapse all", () => {
    const { rerender } = renderHeader();
    const expand = screen.getByRole("button", { name: "Expand all notes" });
    expect(expand).toHaveAttribute("aria-keyshortcuts", "E");
    expect(expand).not.toHaveAttribute("aria-pressed");

    rerender(
      <TooltipProvider delayDuration={0}>
        <PassageViewHeader {...baseProps} areAllNotesExpanded />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole("button", { name: "Collapse all notes" }),
    ).toBeInTheDocument();
  });

  it("calls the toggle when clicked", async () => {
    const user = userEvent.setup();
    const onToggleExpandAllNotes = vi.fn();
    renderHeader({ hasAnyNotes: true, onToggleExpandAllNotes });

    await user.click(screen.getByRole("button", { name: "Expand all notes" }));
    expect(onToggleExpandAllNotes).toHaveBeenCalledTimes(1);
  });
});
