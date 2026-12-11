import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { HighlightMarkPopover } from "./highlight-mark-popover";

const anchorRect = {
  top: 120,
  left: 160,
  bottom: 140,
  right: 220,
  width: 60,
  height: 20,
  x: 160,
  y: 120,
  toJSON: () => ({}),
} satisfies DOMRect;

describe("HighlightMarkPopover", () => {
  it("recolors a highlight via its named swatch button", async () => {
    const user = userEvent.setup();
    const onRecolor = vi.fn();

    render(
      <HighlightMarkPopover
        anchorRect={anchorRect}
        highlightId="hl_123"
        currentColor="yellow"
        onDelete={() => {}}
        onRecolor={onRecolor}
        onClose={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Change to Green" }));
    expect(onRecolor).toHaveBeenCalledWith("green");
  });

  it("deletes a highlight via its named remove button", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();

    render(
      <HighlightMarkPopover
        anchorRect={anchorRect}
        highlightId="hl_123"
        currentColor="yellow"
        onDelete={onDelete}
        onRecolor={() => {}}
        onClose={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Remove highlight" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
