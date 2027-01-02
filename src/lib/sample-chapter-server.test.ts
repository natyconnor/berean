import { getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPassage } from "../../convex/esv";
import * as sampleChapter from "../../convex/sampleChapter";
import type { EsvChapterData } from "../../convex/lib/publicValues";
import { createFakeConvexCtx, handlerOf } from "@/test/fake-convex-ctx";

vi.mock("../../convex/esv", () => ({ fetchPassage: vi.fn() }));

const DAY_MS = 24 * 60 * 60 * 1000;
const fetchText = vi.mocked(fetchPassage);

function textOf(canonical: string) {
  return { canonical } as unknown as EsvChapterData;
}

describe("sampleChapter.getText", () => {
  const fake = { current: createFakeConvexCtx() };

  function getText(query: string) {
    const run = (
      reference: FunctionReference<"query" | "mutation", "internal">,
      args: object,
    ) => {
      const name = getFunctionName(reference).split(":")[1];
      const fn = sampleChapter[name as "savedText" | "saveText"];
      return handlerOf(fn)(fake.current.ctx, args);
    };
    const ctx = { runQuery: run, runMutation: run };
    return handlerOf(sampleChapter.getText)(ctx as never, { query });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("ESV_API_KEY", "test-key");
    fake.current = createFakeConvexCtx();
    fetchText.mockReset();
    fetchText.mockResolvedValue(textOf("first"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("refuses any other chapter without asking the ESV API", async () => {
    for (const query of ["John 2", "Romans 8", "John 1-21", "john 1", ""]) {
      await expect(getText(query)).rejects.toThrow("Sign in");
    }
    expect(fetchText).not.toHaveBeenCalled();
    expect(fake.current.rows("sampleChapterTexts")).toEqual([]);
  });

  it("asks the ESV API once a day for each chapter", async () => {
    expect(await getText("John 1")).toEqual(textOf("first"));
    vi.advanceTimersByTime(DAY_MS - 1);
    expect(await getText("John 1")).toEqual(textOf("first"));
    expect(fetchText).toHaveBeenCalledTimes(1);

    fetchText.mockResolvedValue(textOf("second"));
    vi.advanceTimersByTime(1);
    expect(await getText("John 1")).toEqual(textOf("second"));
    expect(fetchText).toHaveBeenCalledTimes(2);
    expect(fake.current.rows("sampleChapterTexts")).toHaveLength(1);

    await getText("Genesis 1");
    expect(fake.current.rows("sampleChapterTexts")).toHaveLength(2);
  });

  it("gives out the last text when the ESV API fails", async () => {
    await getText("John 1");
    vi.advanceTimersByTime(DAY_MS * 3);
    fetchText.mockRejectedValue(new Error("down"));

    expect(await getText("John 1")).toEqual(textOf("first"));
    await expect(getText("Genesis 1")).rejects.toThrow("down");
  });
});

describe("sampleChapter.bringOverWork", () => {
  const verseRef = { book: "John", chapter: 1, startVerse: 5, endVerse: 5 };
  const work = {
    notes: [
      {
        body: {
          version: 1,
          segments: [{ type: "text", text: "Light in darkness" }],
        },
        tags: ["light"],
        verseRef,
      },
    ],
    highlights: [
      {
        book: "John",
        chapter: 1,
        verse: 5,
        startOffset: 0,
        endOffset: 9,
        color: "yellow",
      },
    ],
    hearts: [{ book: "John", chapter: 1, startVerse: 14, endVerse: 14 }],
    timeZone: "America/Chicago",
  };
  const bringOver = handlerOf(sampleChapter.bringOverWork);

  it("needs a signed-in user", async () => {
    const { ctx, rows } = createFakeConvexCtx();
    await expect(bringOver(ctx, work)).rejects.toThrow();
    expect(rows("notes")).toEqual([]);
  });

  it("saves the notes, highlights and hearts to the account", async () => {
    const { ctx, rows, signIn } = createFakeConvexCtx();
    signIn("users:1");
    const ids = await bringOver(ctx, work);

    expect(rows("notes")).toMatchObject([
      { userId: "users:1", content: "Light in darkness", tags: ["light"] },
    ]);
    expect(ids).toEqual(rows("notes").map((note) => note._id));
    expect(rows("noteVerseLinks")).toHaveLength(1);
    expect(rows("highlights")).toMatchObject([
      { userId: "users:1", ...work.highlights[0] },
    ]);
    expect(rows("savedVerses")).toMatchObject([{ userId: "users:1" }]);
  });

  it("changes nothing when the same work is sent twice", async () => {
    const { ctx, rows, signIn } = createFakeConvexCtx();
    signIn("users:1");
    const tables = ["notes", "noteVerseLinks", "highlights", "savedVerses"];
    const first = await bringOver(ctx, work);
    const before = tables.map(rows);

    expect(await bringOver(ctx, work)).toEqual(first);
    expect(tables.map(rows)).toEqual(before);
  });

  it("keeps a note whose text is on another verse or in another account", async () => {
    const { ctx, rows, signIn } = createFakeConvexCtx();
    signIn("users:1");
    await bringOver(ctx, work);
    const [note] = work.notes;
    await bringOver(ctx, {
      ...work,
      notes: [
        { ...note, verseRef: { ...verseRef, startVerse: 9, endVerse: 9 } },
      ],
    });
    expect(rows("notes")).toHaveLength(2);

    signIn("users:2");
    await bringOver(ctx, work);
    expect(rows("notes")).toHaveLength(3);
    expect(rows("highlights")).toHaveLength(2);
  });
});
