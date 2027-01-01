import { render, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { convexMock } from "@/test/convex-mock";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { BringOverSampleWork } from "./bring-over-sample-work";
import {
  changeSampleWork,
  readSampleWork,
  visitorWork,
  type SampleWork,
} from "./sample-work";

vi.mock("convex/react", () => import("@/test/convex-mock"));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const bringOverWork = convexMock.mutation(api.sampleChapter.bringOverWork);
const saveDraft = convexMock.mutation(api.noteDrafts.upsert);

const verseRef = { book: "John", chapter: 1, startVerse: 5, endVerse: 5 };
const body = (text: string) => ({
  version: 1 as const,
  segments: [{ type: "text" as const, text }],
});
const times = { createdAt: 1, updatedAt: 2 };

function addVisitorWork() {
  changeSampleWork((work): SampleWork => ({
    notes: [
      ...work.notes,
      { id: "n1", body: body("Light"), tags: ["light"], verseRef, ...times },
    ],
    drafts: [
      {
        clientKey: "edit-key",
        noteId: "n1",
        body: body("Light, still"),
        tags: ["light"],
        verseRef,
        ...times,
      },
      {
        clientKey: "new-key",
        body: body("Unfinished"),
        tags: ["example"],
        verseRef,
        ...times,
      },
    ],
    highlights: [
      {
        id: "h1",
        verse: 5,
        startOffset: 0,
        endOffset: 4,
        color: "yellow",
        createdAt: 1,
      },
    ],
    hearts: [{ id: "s1", startVerse: 14, endVerse: 14, createdAt: 1 }],
  }));
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  bringOverWork.mockResolvedValue(["notes:9" as Id<"notes">]);
  saveDraft.mockResolvedValue("noteDrafts:1" as Id<"noteDrafts">);
});

afterEach(() => localStorage.clear());

describe("BringOverSampleWork", () => {
  it("does nothing when the visitor wrote nothing", () => {
    render(<BringOverSampleWork />);
    expect(bringOverWork).not.toHaveBeenCalled();
  });

  it("saves everything but the example, then clears this browser's copy", async () => {
    addVisitorWork();
    render(<BringOverSampleWork />);
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

    expect(bringOverWork).toHaveBeenCalledTimes(1);
    expect(bringOverWork.mock.calls[0][0]).toMatchObject({
      notes: [{ body: body("Light"), tags: ["light"], verseRef }],
      highlights: [
        {
          book: "John",
          chapter: 1,
          verse: 5,
          startOffset: 0,
          endOffset: 4,
          color: "yellow",
        },
      ],
      hearts: [{ book: "John", chapter: 1, startVerse: 14, endVerse: 14 }],
    });

    const [edit, unfinished] = saveDraft.mock.calls.map(([args]) => args);
    expect(edit).toMatchObject({ noteId: "notes:9", tags: ["light"] });
    expect(unfinished).toMatchObject({ body: body("Unfinished"), tags: [] });
    expect(unfinished).not.toHaveProperty("noteId");
    expect(visitorWork(readSampleWork())).toBeNull();
  });

  it.each([
    ["notes", () => bringOverWork.mockRejectedValue(new Error("offline"))],
    ["a draft", () => saveDraft.mockRejectedValue(new Error("offline"))],
  ])("keeps the work here when saving %s fails", async (_what, fail) => {
    addVisitorWork();
    fail();
    const before = readSampleWork();
    render(<BringOverSampleWork />);
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));

    expect(toast.success).not.toHaveBeenCalled();
    expect(readSampleWork()).toEqual(before);
  });
});
