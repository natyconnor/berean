import { act, renderHook } from "@testing-library/react";
import { ConvexError } from "convex/values";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveMemorizeTarget } from "@/lib/memorize-target";
import { convexMock } from "@/test/convex-mock";
import { esvChapter, passageView } from "@/test/fixtures";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  memorizeStartHref,
  overlapErrorMessage,
  useMemorizeStart,
} from "./use-memorize-start";

vi.mock("convex/react", () => import("@/test/convex-mock"));

const memorize = convexMock.mutation(api.verseMemory.memorize);
const createAndMemorize = convexMock.mutation(api.packs.createAndMemorize);
const createPack = convexMock.mutation(api.packs.create);
const startPreset = convexMock.mutation(api.packs.startPreset);
const startPassage = convexMock.mutation(api.passageMemory.start);
const fetchChaptersBatchMock = convexMock.action(api.esv.getChaptersBatch);
const memorizeStatus = convexMock.query(api.verseMemory.memorizeStatus);
const getForPack = convexMock.query(api.passageMemory.getForPack);

const REF_1 = "ref1" as Id<"verseRefs">;

function psalmChapter(verseCount: number) {
  return esvChapter(
    "Psalm 1",
    Array.from(
      { length: verseCount },
      (_, index) => `Verse ${index + 1} of the psalm.`,
    ),
  );
}

beforeEach(() => {
  memorizeStatus.mockReturnValue({ state: "none", allHearted: false });
  startPassage.mockResolvedValue(passageView([]));
  sessionStorage.clear();
});

describe("useMemorizeStart", () => {
  it("memorizes a verse on its own", async () => {
    memorize.mockResolvedValue({
      added: 1,
      alreadyMemorizing: 0,
      verseRefIds: [REF_1],
    });
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 }],
    });

    let outcome: Awaited<ReturnType<typeof result.current.start>> | undefined;
    await act(async () => {
      outcome = await result.current.start(resolved);
    });

    expect(memorize).toHaveBeenCalledWith({
      spans: [{ book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 }],
      now: expect.any(Number) as number,
    });
    expect(outcome).toEqual({
      mode: "verse",
      destination: {
        kind: "verse",
        verseRefId: "ref1",
        span: { book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 },
      },
      alreadyMemorizing: false,
    });
  });

  it("reports a verse that was already being memorized", async () => {
    memorize.mockResolvedValue({
      added: 0,
      alreadyMemorizing: 1,
      verseRefIds: [REF_1],
    });
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }],
    });

    await act(async () => {
      await expect(result.current.start(resolved)).resolves.toMatchObject({
        alreadyMemorizing: true,
      });
    });
  });

  it("creates a pack named by the user, or by its title", async () => {
    createAndMemorize.mockResolvedValue({
      packId: "pack1" as Id<"packs">,
    });
    const { result } = renderHook(() => useMemorizeStart());
    const spans = [1, 3, 5, 7].map((verse) => ({
      book: "Philippians",
      chapter: 2,
      startVerse: verse,
      endVerse: verse,
    }));
    const resolved = resolveMemorizeTarget({ kind: "spans", spans });

    await act(async () => {
      await expect(
        result.current.start(resolved, { name: "  Team verses  " }),
      ).resolves.toEqual({
        mode: "pack",
        destination: { kind: "pack", packId: "pack1" },
        alreadyMemorizing: false,
      });
    });
    expect(createAndMemorize).toHaveBeenLastCalledWith({
      name: "Team verses",
      spans,
      now: expect.any(Number) as number,
    });

    await act(async () => {
      await result.current.start(resolved, { name: "   " });
    });
    expect(createAndMemorize).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: "4 verses" }),
    );
  });

  it("starts a preset passage from ESV pieces", async () => {
    startPreset.mockResolvedValue({
      packId: "pack23" as Id<"packs">,
      created: true,
    });
    getForPack.mockReturnValue(null);
    fetchChaptersBatchMock.mockResolvedValue([
      { chapter: 23, data: psalmChapter(6) },
    ]);
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "chapters",
      book: "Psalms",
      startChapter: 23,
      endChapter: 23,
      presetId: "psalm-23",
    });

    await act(async () => {
      await expect(result.current.start(resolved)).resolves.toEqual({
        mode: "passage",
        destination: { kind: "pack", packId: "pack23" },
        alreadyMemorizing: false,
      });
    });

    expect(startPreset).toHaveBeenCalledWith({
      presetId: "psalm-23",
    });
    expect(createPack).not.toHaveBeenCalled();
    expect(getForPack).toHaveBeenCalledWith(
      expect.objectContaining({ packId: "pack23" }),
    );
    expect(fetchChaptersBatchMock).toHaveBeenCalledWith({
      book: "Psalms",
      chapters: [23],
    });
    const [startArgs] = startPassage.mock.calls[0];
    expect(startArgs.packId).toBe("pack23");
    expect(startArgs.pieces.length).toBeGreaterThan(0);
  });

  it("starts a partial-chapter passage keyed by its range", async () => {
    createPack.mockResolvedValue("packPhil" as Id<"packs">);
    getForPack.mockReturnValue(null);
    fetchChaptersBatchMock.mockResolvedValue([
      { chapter: 2, data: psalmChapter(30) },
    ]);
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "Philippians", chapter: 2, startVerse: 1, endVerse: 11 }],
    });

    await act(async () => {
      await expect(result.current.start(resolved)).resolves.toEqual({
        mode: "passage",
        destination: { kind: "pack", packId: "packPhil" },
        alreadyMemorizing: false,
      });
    });

    expect(createPack).toHaveBeenCalledWith({
      name: "Philippians 2:1\u201311",
      kind: "scope",
      scope: {
        books: ["Philippians"],
        chapterRanges: [
          { book: "Philippians", startChapter: 2, endChapter: 2 },
        ],
        tags: [],
        tagMatchMode: "any",
      },
      passageRange: {
        book: "Philippians",
        startChapter: 2,
        startVerse: 1,
        endChapter: 2,
        endVerse: 11,
      },
    });
    const [startArgs] = startPassage.mock.calls[0];
    expect(startArgs.packId).toBe("packPhil");
    expect(startArgs.pieces[0]?.startVerse).toBe(1);
    expect(startArgs.pieces.at(-1)?.endVerse).toBe(11);
    expect(startArgs.pieces.every((piece) => piece.endVerse <= 11)).toBe(true);
  });

  it("memorizes a passage that groups into one piece as one verse card", async () => {
    memorize.mockResolvedValue({
      added: 1,
      alreadyMemorizing: 0,
      verseRefIds: ["ref23" as Id<"verseRefs">],
    });
    fetchChaptersBatchMock.mockResolvedValue([
      {
        chapter: 23,
        data: {
          canonical: "Psalm 23",
          copyright: "ESV",
          verses: [1, 2, 3, 4, 5, 6].map((number) => ({
            number,
            text: "The Lord is my shepherd,",
          })),
        },
      },
    ]);
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "Psalms", chapter: 23, startVerse: 1, endVerse: 4 }],
    });
    expect(resolved.mode).toBe("passage");

    await act(async () => {
      await expect(result.current.start(resolved)).resolves.toEqual({
        mode: "verse",
        destination: {
          kind: "verse",
          verseRefId: "ref23",
          span: { book: "Psalms", chapter: 23, startVerse: 1, endVerse: 4 },
        },
        alreadyMemorizing: false,
        asOneCard: true,
      });
    });
    expect(createPack).not.toHaveBeenCalled();
    expect(startPassage).not.toHaveBeenCalled();
  });

  it("starts a range preset from its own pack", async () => {
    startPreset.mockResolvedValue({
      packId: "packHymn" as Id<"packs">,
      created: true,
    });
    getForPack.mockReturnValue(null);
    fetchChaptersBatchMock.mockResolvedValue([
      { chapter: 2, data: psalmChapter(30) },
    ]);
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "Philippians", chapter: 2, startVerse: 5, endVerse: 11 }],
      presetId: "philippians-2-5-11",
    });

    await act(async () => {
      await result.current.start(resolved);
    });

    expect(startPreset).toHaveBeenCalledWith({
      presetId: "philippians-2-5-11",
    });
    expect(createPack).not.toHaveBeenCalled();
    const [startArgs] = startPassage.mock.calls[0];
    expect(startArgs.pieces[0]?.startVerse).toBe(5);
    expect(startArgs.pieces.at(-1)?.endVerse).toBe(11);
  });

  it("reuses a scope pack whose passage already started", async () => {
    createPack.mockResolvedValue("pack5" as Id<"packs">);
    getForPack.mockReturnValue(passageView([]));
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "chapters",
      book: "Matthew",
      startChapter: 5,
      endChapter: 7,
    });

    await act(async () => {
      await expect(result.current.start(resolved)).resolves.toEqual({
        mode: "passage",
        destination: { kind: "pack", packId: "pack5" },
        alreadyMemorizing: true,
      });
    });

    expect(createPack).toHaveBeenCalledWith({
      name: "Matthew 5\u20137",
      kind: "scope",
      scope: {
        books: ["Matthew"],
        chapterRanges: [{ book: "Matthew", startChapter: 5, endChapter: 7 }],
        tags: [],
        tagMatchMode: "any",
      },
    });
    expect(fetchChaptersBatchMock).not.toHaveBeenCalled();
    expect(startPassage).not.toHaveBeenCalled();
  });

  it("rejects a passage that overlaps one being memorized before any pack exists", async () => {
    memorizeStatus.mockReturnValue({
      state: "overlaps",
      title: "More than conquerors",
      destination: { kind: "pack", packId: "pack828" as Id<"packs"> },
      allHearted: false,
    });
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "chapters",
      book: "Romans",
      startChapter: 8,
      endChapter: 8,
    });

    await act(async () => {
      await expect(result.current.start(resolved)).rejects.toThrow(
        "This overlaps More than conquerors, which you're memorizing. Stop it first to memorize Romans 8.",
      );
    });
    expect(memorizeStatus).toHaveBeenCalledWith({
      spans: [{ book: "Romans", chapter: 8, startVerse: 1, endVerse: 39 }],
    });
    expect(createPack).not.toHaveBeenCalled();
    expect(startPreset).not.toHaveBeenCalled();
    expect(startPassage).not.toHaveBeenCalled();
    expect(fetchChaptersBatchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid targets and server errors", async () => {
    memorize.mockRejectedValue(new Error("down"));
    const { result } = renderHook(() => useMemorizeStart());

    await act(async () => {
      await expect(
        result.current.start(
          resolveMemorizeTarget({
            kind: "chapters",
            book: "Romans",
            startChapter: 1,
            endChapter: 21,
          }),
        ),
      ).rejects.toThrow("Pick up to 20 chapters");
    });

    await act(async () => {
      await expect(
        result.current.start(
          resolveMemorizeTarget({
            kind: "spans",
            spans: [{ book: "John", chapter: 3, startVerse: 16, endVerse: 16 }],
          }),
        ),
      ).rejects.toThrow("down");
    });
    expect(result.current.pending).toBe(false);
  });

  it("starts once when called twice in a row", async () => {
    memorize.mockResolvedValue({
      added: 1,
      alreadyMemorizing: 0,
      verseRefIds: [REF_1],
    });
    const { result } = renderHook(() => useMemorizeStart());
    const resolved = resolveMemorizeTarget({
      kind: "spans",
      spans: [{ book: "Romans", chapter: 8, startVerse: 28, endVerse: 28 }],
    });

    await act(async () => {
      await Promise.all([
        result.current.start(resolved),
        result.current.start(resolved),
      ]);
    });

    expect(memorize).toHaveBeenCalledTimes(1);
  });
});

describe("overlapErrorMessage", () => {
  it("pulls the overlap sentence out of a Convex error", () => {
    expect(
      overlapErrorMessage(
        new Error(
          "[CONVEX M(passageMemory:start)] [Request ID: 1] Server Error\nUncaught Error: This overlaps Romans 8, which you're memorizing. Stop it first.\n    at handler (../convex/passageMemory.ts:130:13)",
        ),
      ),
    ).toBe("This overlaps Romans 8, which you're memorizing. Stop it first.");
    expect(overlapErrorMessage(new Error("down"))).toBeNull();
  });

  it("reads the overlap sentence from a ConvexError's data", () => {
    // Production hides the message of a plain server Error; ConvexError data
    // reaches the client intact.
    const error = new ConvexError(
      "This overlaps Romans 8, which you're memorizing. Stop it first.",
    );
    error.message = "[CONVEX M(passageMemory:start)] Server Error";
    expect(overlapErrorMessage(error)).toBe(
      "This overlaps Romans 8, which you're memorizing. Stop it first.",
    );
  });
});

describe("memorizeStartHref", () => {
  it("links a verse to its learn session", () => {
    expect(
      memorizeStartHref(
        {
          kind: "verse",
          verseRefId: "ref1" as never,
          span: { book: "1 Samuel", chapter: 12, startVerse: 23, endVerse: 24 },
        },
        "/passage/1-samuel/12?x=1",
      ),
    ).toBe(
      "/memory/learn?book=1+Samuel&chapter=12&startVerse=23&endVerse=24&return=%2Fpassage%2F1-samuel%2F12%3Fx%3D1",
    );
  });

  it("links a pack or passage to its learn session", () => {
    expect(
      memorizeStartHref({ kind: "pack", packId: "pack1" as never }, "/memory"),
    ).toBe("/memory/pack1/learn?return=%2Fmemory");
    expect(
      memorizeStartHref({ kind: "pack", packId: "pack1" as never }, ""),
    ).toBe("/memory/pack1/learn");
  });
});
