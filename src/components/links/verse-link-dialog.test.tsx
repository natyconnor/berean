import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { renderWithProviders } from "@/test/render-with-providers";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { VerseLinkDialog } from "./verse-link-dialog";

vi.mock("convex/react", () => import("@/test/convex-mock"));

const findOrCreateRef = convexMock.mutation(api.verseRefs.findOrCreate);
const createLink = convexMock.mutation(api.verseLinks.create);

const sourceRef = {
  book: "John",
  chapter: 1,
  startVerse: 1,
  endVerse: 1,
};

function renderDialog() {
  return renderWithProviders(
    <VerseLinkDialog open onOpenChange={() => {}} sourceRef={sourceRef} />,
  );
}

describe("VerseLinkDialog", () => {
  beforeEach(() => {
    findOrCreateRef.mockResolvedValue("ref-id" as Id<"verseRefs">);
    createLink.mockResolvedValue("link-id" as Id<"verseLinks">);
  });

  it.each(["John 3:0", "John 3:5-3"])("does not save %s", async (input) => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByPlaceholderText(/target verse/i), input);
    await user.click(screen.getByRole("button", { name: /create link/i }));

    expect(screen.getByText(/enter a valid reference/i)).toBeInTheDocument();
    expect(findOrCreateRef).not.toHaveBeenCalled();
    expect(createLink).not.toHaveBeenCalled();
  });

  it("saves a valid reference", async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(screen.getByPlaceholderText(/target verse/i), "John 3:16");
    await user.click(screen.getByRole("button", { name: /create link/i }));

    expect(findOrCreateRef).toHaveBeenCalled();
    expect(createLink).toHaveBeenCalled();
  });
});
