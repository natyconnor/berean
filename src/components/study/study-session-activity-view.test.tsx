import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { setCachedPassage } from "@/lib/esv-passage-cache";
import { convexMock, LOADING } from "@/test/convex-mock";
import { esvChapter } from "@/test/fixtures";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { toEsvQuery } from "../../../shared/esv-query";
import { StudySessionActivityView } from "./study-session-activity-view";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("convex-helpers/react/cache", () => import("@/test/convex-mock"));

const findOrCreateRef = convexMock.mutation(api.verseRefs.findOrCreate);

beforeEach(() => {
  convexMock.query(api.userSettings.getTutorialStatus).mockReturnValue(LOADING);
  convexMock
    .mutation(api.notes.create)
    .mockResolvedValue("notes:new" as Id<"notes">);
  findOrCreateRef.mockResolvedValue("verseRefs:1" as Id<"verseRefs">);
  convexMock
    .mutation(api.noteVerseLinks.link)
    .mockResolvedValue("noteVerseLinks:1" as Id<"noteVerseLinks">);
  // Longer than the three verses a chapter preview shows.
  setCachedPassage(
    toEsvQuery("Psalms", 23),
    esvChapter("Psalm 23", [
      "The LORD is my shepherd",
      "He makes me lie down",
      "He restores my soul",
      "Even though I walk",
      "You prepare a table",
      "Surely goodness and mercy",
    ]),
  );
});

it("teaches a whole-chapter note as the chapter, and links a follow-up to it", async () => {
  render(
    <StudySessionActivityView
      scopeLabel="Psalms"
      notes={[
        {
          noteId: "n1",
          content: "On the whole psalm",
          tags: [],
          refs: [
            {
              book: "Psalms",
              chapter: 23,
              startVerse: 1,
              endVerse: 1,
              scope: "chapter",
            },
          ],
        },
      ]}
    />,
  );

  expect(
    (await screen.findAllByRole("heading", { name: "Psalm 23" })).length,
  ).toBeGreaterThan(0);
  expect(
    screen.getAllByText(/Surely goodness and mercy/).length,
  ).toBeGreaterThan(0);

  fireEvent.keyDown(document.body, { key: "Enter" });
  fireEvent.change(screen.getByLabelText("New note for this passage"), {
    target: { value: "He leads" },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await Promise.resolve();
  });
  await vi.waitFor(() =>
    expect(findOrCreateRef).toHaveBeenCalledWith(
      expect.objectContaining({ chapter: 23, scope: "chapter" }),
    ),
  );
});
