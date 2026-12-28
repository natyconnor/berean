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

  it("starts the chapter range over for another book, and closes with its book", async () => {
    render(<PickerHarness />);
    const listRow = (name: string) => {
      const row = screen
        .getAllByRole("button", { name: new RegExp(name) })
        .at(-1);
      if (!row) throw new Error(`expected a ${name} row`);
      return row;
    };
    await userEvent.click(listRow("Genesis"));
    await userEvent.click(listRow("Exodus"));

    const [genesisBadge] = screen.getAllByText("Genesis");
    if (!genesisBadge) throw new Error("expected a Genesis badge");
    await userEvent.click(genesisBadge);
    expect(screen.getByText("Genesis chapters (1–50)")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("Start"), "1");

    const [exodusBadge] = screen.getAllByText("Exodus");
    if (!exodusBadge) throw new Error("expected an Exodus badge");
    await userEvent.click(exodusBadge);
    expect(screen.getByText("Exodus chapters (1–40)")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Start")).toHaveValue(null);

    await userEvent.click(listRow("Leviticus"));
    await userEvent.click(listRow("Exodus"));
    expect(screen.queryByPlaceholderText("Start")).not.toBeInTheDocument();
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
