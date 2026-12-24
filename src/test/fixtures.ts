/**
 * Data that many component tests need in full to satisfy a Convex result type.
 * Each factory returns something valid; pass what the test is about. Add one
 * here only when several test files repeat the same setup.
 */
import type { FunctionReturnType } from "convex/server";

import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { getSessionNow } from "@/hooks/use-live-now";

import type { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { EsvChapterData } from "../../shared/esv-api";

type InMemoryVerse = FunctionReturnType<
  typeof api.verseMemory.listInMemory
>[number];
type MemoryStats = FunctionReturnType<typeof api.verseMemory.memoryStats>;

/** One verse as `verseMemory.listInMemory` and its siblings return it. */
export function inMemoryVerse(
  book: string,
  chapter: number,
  verses: number | [start: number, end: number],
  memory: Partial<InMemoryVerse["memory"]> = {},
): InMemoryVerse {
  const [startVerse, endVerse] =
    typeof verses === "number" ? [verses, verses] : verses;
  return {
    verseRefId: `verse_${book}_${chapter}_${startVerse}` as Id<"verseRefs">,
    book,
    chapter,
    startVerse,
    endVerse,
    memory: {
      status: "new",
      learnStage: 0,
      stageReps: 0,
      ease: 2.3,
      intervalDays: 0,
      dueAt: 0,
      consecutiveCorrect: 0,
      lapses: 0,
      lastReviewedAt: undefined,
      earlyReviewApplied: undefined,
      ...memory,
    },
    packIds: [],
  };
}

/** `verseMemory.memoryStats`: nothing in Memory unless the test says so. */
export function memoryStats(counts: Partial<MemoryStats> = {}): MemoryStats {
  return {
    new: 0,
    learning: 0,
    reviewing: 0,
    mastered: 0,
    total: 0,
    due: 0,
    learningDue: 0,
    ...counts,
  };
}

/** A passage being learned, as `passageMemory.getForPack` returns it. */
export function passageView(
  pieces: PassageView["pieces"],
  extra: Partial<PassageView> = {},
): PassageView {
  const now = getSessionNow();
  return {
    _id: "passage_1" as Id<"passageMemory">,
    packId: "pack_1" as Id<"packs">,
    status: "building",
    pieces,
    addsOnDay: 0,
    ease: 2.3,
    intervalDays: 0,
    dueAt: now,
    consecutiveCorrect: 0,
    lapses: 0,
    stageReps: 0,
    needsCelebration: false,
    createdAt: now,
    updatedAt: now,
    remainingIntroduces: 5,
    frontierIndex: 0,
    rehearsalStartIndex: 0,
    ropePieceIndexes: [],
    ...extra,
  };
}

/** An ESV chapter whose verses are numbered from 1. */
export function esvChapter(
  canonical: string,
  verseTexts: string[],
): EsvChapterData {
  return {
    canonical,
    copyright: "ESV",
    verses: verseTexts.map((text, index) => ({ number: index + 1, text })),
  };
}
