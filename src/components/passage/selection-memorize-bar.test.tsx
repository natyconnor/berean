import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SelectionMemorizeBar } from "./selection-memorize-bar";

function renderBar(
  overrides: Partial<ComponentProps<typeof SelectionMemorizeBar>> = {},
) {
  const props = {
    reference: "Psalm 1:5–6",
    hearted: false,
    stopsMemorizing: false,
    onToggleHeart: vi.fn(),
    onOfferChoices: vi.fn(),
    onClear: vi.fn(),
    ...overrides,
  };
  render(<SelectionMemorizeBar {...props} />);
  return props;
}

describe("SelectionMemorizeBar", () => {
  it("shows the range with Heart and clear, and no Memorize", async () => {
    const user = userEvent.setup();
    const props = renderBar();

    const toolbar = screen.getByRole("toolbar", {
      name: "Selected verses, Psalm 1:5–6",
    });
    expect(toolbar).toHaveTextContent("Psalm 1:5–6");
    expect(
      screen.queryByRole("button", { name: "Memorize" }),
    ).not.toBeInTheDocument();

    const heart = screen.getByRole("button", { name: "Heart Verses" });
    expect(heart).toHaveTextContent("Heart Verses");
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await user.click(heart);
    expect(props.onToggleHeart).toHaveBeenCalledWith(heart);
    expect(props.onOfferChoices).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(props.onClear).toHaveBeenCalledOnce();
  });

  it("offers Memorize or Unheart when Hearted is clicked", async () => {
    const user = userEvent.setup();
    const props = renderBar({ hearted: true });

    const heart = screen.getByRole("button", {
      name: "Hearted. Memorize or unheart",
    });
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(heart).toHaveTextContent("Hearted");
    await user.click(heart);

    expect(props.onOfferChoices).toHaveBeenCalledWith(heart);
    expect(props.onToggleHeart).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("unhearts right away when it offers no choices", async () => {
    const user = userEvent.setup();
    const props = renderBar({ hearted: true, onOfferChoices: undefined });

    const heart = screen.getByRole("button", { name: "Hearted" });
    await user.click(heart);
    expect(props.onToggleHeart).toHaveBeenCalledWith(heart);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks the memorizing confirm when unhearting stops memorizing", async () => {
    const user = userEvent.setup();
    const props = renderBar({ hearted: true, stopsMemorizing: true });

    const heart = screen.getByRole("button", { name: "Hearted" });
    await user.click(heart);
    const dialog = screen.getByRole("alertdialog", {
      name: "Unheart Psalm 1:5–6?",
    });
    expect(dialog).toHaveTextContent("Unhearting also stops memorizing it.");
    expect(props.onOfferChoices).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Keep" }));
    expect(props.onToggleHeart).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(heart);
    await user.click(screen.getByRole("button", { name: "Unheart and stop" }));
    expect(props.onToggleHeart).toHaveBeenCalledWith(heart);
  });

  it("drops an open confirm for good when memorizing stops elsewhere", async () => {
    const user = userEvent.setup();
    const bar = (stopsMemorizing: boolean) => (
      <SelectionMemorizeBar
        reference="Psalm 1:5–6"
        hearted
        stopsMemorizing={stopsMemorizing}
        onToggleHeart={vi.fn()}
        onClear={vi.fn()}
      />
    );
    const { rerender } = render(bar(true));
    await user.click(screen.getByRole("button", { name: "Hearted" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();

    rerender(bar(false));
    rerender(bar(true));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
