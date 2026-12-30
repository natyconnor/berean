import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/render-with-providers";

import { TagPicker } from "./tag-picker";

function renderPicker(
  availableTags: string[],
  { allowCreate = true }: { allowCreate?: boolean } = {},
) {
  const onAddTag = vi.fn();
  renderWithProviders(
    <TagPicker
      availableTags={availableTags}
      selectedTags={[]}
      onAddTag={onAddTag}
      onRemoveTag={vi.fn()}
      allowCreate={allowCreate}
    />,
  );
  return onAddTag;
}

describe("TagPicker", () => {
  it.each([
    ["the tag itself, over one that contains it", ["beloved", "love"], "love"],
    ["a new tag, when others only contain it", ["beloved"], "love"],
    ["the tag it starts", ["compassion", "passion"], "passion"],
  ])("Enter adds %s", async (_name, availableTags, added) => {
    const user = userEvent.setup();
    const onAddTag = renderPicker(availableTags);

    const typed = added === "passion" ? "pass" : added;
    await user.type(screen.getByRole("textbox"), `${typed}{Enter}`);

    expect(onAddTag.mock.calls).toEqual([[added]]);
  });

  it("adds the suggestion picked with the arrow keys", async () => {
    const user = userEvent.setup();
    const onAddTag = renderPicker(["beloved"]);

    await user.type(screen.getByRole("textbox"), "love{ArrowDown}{Enter}");

    expect(onAddTag.mock.calls).toEqual([["beloved"]]);
  });

  it("picks the first match where new tags can't be made", async () => {
    const user = userEvent.setup();
    const onAddTag = renderPicker(["beloved"], { allowCreate: false });

    await user.type(screen.getByRole("textbox"), "love{Enter}");

    expect(onAddTag.mock.calls).toEqual([["beloved"]]);
  });
});
