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
      <button
        type="button"
        onClick={(event) => {
          if (memorize.state.kind === "memorize") {
            memorize.onMemorize(event.currentTarget);
          } else {
            memorize.onOpenPack(memorize.state.packId);
          }
        }}
      >
        {memorize.state.kind === "memorize"
          ? `Memorize ${memorize.state.title}`
          : `Open ${memorize.state.title}`}
      </button>
    ) : null,
}));

function memorizeControl(
  state: ChapterMemorizeControl["state"],
): ChapterMemorizeControl {
  return { state, onMemorize: vi.fn(), onOpenPack: vi.fn() };
}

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
  onToggleFocusMode: vi.fn(),
  onToggleSectionHeaders: vi.fn(),
  showSectionHeaders: false,
  areAllNotesExpanded: false,
  isFocusMode: false,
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
  it("opens the Memorize dialog with Focus off or on", async () => {
    const user = userEvent.setup();
    const memorize = memorizeControl({ kind: "memorize", title: "Mark 9" });
    const { rerender } = renderHeader({ memorize });

    const button = screen.getByRole("button", { name: "Memorize Mark 9" });
    await user.click(button);
    expect(memorize.onMemorize).toHaveBeenCalledWith(button);
    expect(memorize.onOpenPack).not.toHaveBeenCalled();

    rerender(
      <TooltipProvider delayDuration={0}>
        <PassageViewHeader {...baseProps} isFocusMode memorize={memorize} />
      </TooltipProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Memorize Mark 9" }));
    expect(memorize.onMemorize).toHaveBeenCalledTimes(2);
  });

  it("opens the pack Memory page when the chapter is already in a pack", async () => {
    const user = userEvent.setup();
    const memorize = memorizeControl({
      kind: "memorized",
      title: "Mark 9",
      packId: "pack_1",
    });
    renderHeader({ isFocusMode: true, memorize });

    await user.click(screen.getByRole("button", { name: "Open Mark 9" }));
    expect(memorize.onOpenPack).toHaveBeenCalledWith("pack_1");
    expect(memorize.onMemorize).not.toHaveBeenCalled();
  });

  it("keeps Memorize with every note expanded", () => {
    const memorize = memorizeControl({ kind: "memorize", title: "Mark 9" });
    renderHeader({ areAllNotesExpanded: true, hasAnyNotes: true, memorize });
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
    expect(screen.queryByRole("switch", { name: /Expand/ })).toBeNull();

    rerender(
      <TooltipProvider delayDuration={0}>
        <PassageViewHeader {...baseProps} areAllNotesExpanded />
      </TooltipProvider>,
    );
    expect(
      screen.getByRole("button", { name: "Collapse all notes" }),
    ).toBeInTheDocument();
  });

  it("has no verse-visibility filter", () => {
    renderHeader({ hasAnyNotes: true, areAllNotesExpanded: true });
    expect(
      screen.queryByRole("button", { name: /All Verses|Noted/ }),
    ).not.toBeInTheDocument();
  });

  it("calls the toggle when clicked", async () => {
    const user = userEvent.setup();
    const onToggleExpandAllNotes = vi.fn();
    renderHeader({ hasAnyNotes: true, onToggleExpandAllNotes });

    await user.click(screen.getByRole("button", { name: "Expand all notes" }));
    expect(onToggleExpandAllNotes).toHaveBeenCalledTimes(1);
  });

  it("shows no Compose or Read controls", () => {
    renderHeader({ hasAnyNotes: true });
    expect(
      screen.queryByRole("button", { name: /Compose/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Read/ }),
    ).not.toBeInTheDocument();
  });
});

describe("PassageViewHeader accessibility and Focus tooltip", () => {
  it("names the Focus switch from its visible label", () => {
    renderHeader();

    const focus = screen.getByRole("switch", { name: /^Focus/ });
    expect(focus).not.toHaveAttribute("aria-label");
    expect(screen.getByLabelText(/^Focus/)).toBe(focus);
  });

  it("shows the Focus tooltip on keyboard focus and dismisses it on Escape without toggling", async () => {
    const user = userEvent.setup();
    renderHeader();

    const expandButton = screen.getByRole("button", {
      name: "Expand all notes",
    });
    const focusSwitch = screen.getByRole("switch", { name: /Focus/ });
    await user.tab();
    expect(expandButton).toHaveFocus();
    await user.tab();

    expect(focusSwitch).toHaveFocus();
    const tooltip = await screen.findByRole("tooltip", {
      name: "Turn on focus mode",
    });
    expect(focusSwitch.getAttribute("aria-describedby")).toBe(tooltip.id);
    expect(focusSwitch).toHaveAttribute("data-state", "unchecked");

    await user.keyboard("{Escape}");

    expect(
      screen.queryByRole("tooltip", { name: "Turn on focus mode" }),
    ).not.toBeInTheDocument();
    expect(focusSwitch).toHaveAttribute("data-state", "unchecked");
    expect(focusSwitch).toHaveFocus();
  });

  it("dismisses a hovered Focus tooltip on Escape", async () => {
    const user = userEvent.setup();
    renderHeader();

    await user.hover(screen.getByText("Focus"));
    expect(
      await screen.findByRole("tooltip", { name: "Turn on focus mode" }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(
      screen.queryByRole("tooltip", { name: "Turn on focus mode" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Focus/ })).toHaveAttribute(
      "data-state",
      "unchecked",
    );
  });
});
