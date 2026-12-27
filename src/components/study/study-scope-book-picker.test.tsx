import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";

import { StudyScopeBookPicker } from "./study-scope-book-picker";
import { useScopeForm } from "./use-scope-form";

function PickerHarness() {
  const form = useScopeForm();
  return (
    <TooltipProvider delayDuration={0}>
      <StudyScopeBookPicker
        selectedBooks={form.selectedBooks}
        chapterRanges={form.chapterRanges}
        onToggleBook={form.onToggleBook}
        onSetChapterRange={form.onSetChapterRange}
      />
    </TooltipProvider>
  );
}

describe("StudyScopeBookPicker", () => {
  it("highlights every chapter until one is picked, and again once cleared", async () => {
    render(<PickerHarness />);

    await userEvent.click(screen.getByRole("button", { name: /Genesis/ }));
    expect(screen.getByText(/All 50 chapters/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "1" }));
    expect(screen.getByText(/Chapter 1/)).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Clear selection" }),
    );
    expect(screen.getByText(/All 50 chapters/)).toBeInTheDocument();
  });

  it("clears the chapter grid when a book is toggled off in the list", async () => {
    render(<PickerHarness />);

    await userEvent.click(screen.getByRole("button", { name: /Genesis/ }));
    await userEvent.click(screen.getByRole("button", { name: "1" }));
    expect(screen.getByText(/Chapter 1/)).toBeInTheDocument();

    const selectedRows = screen.getAllByRole("button", { name: /Genesis/ });
    const listRow = selectedRows.at(-1);
    if (!listRow) throw new Error("expected Genesis list row");
    await userEvent.click(listRow);
    await userEvent.click(screen.getByRole("button", { name: /Genesis/ }));

    expect(screen.getByText(/All 50 chapters/)).toBeInTheDocument();
  });
});
