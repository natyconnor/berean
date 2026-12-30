/**
 * Data that many component tests need in full to satisfy a Convex result type.
 * Each factory returns something valid; pass what the test is about. Add one
 * here only when several test files repeat the same setup.
 */
import type { FunctionReturnType } from "convex/server";

import type { PassageView } from "@/components/memory/passage/passage-session-types";
import type { VerseDetailData } from "@/components/memory/verse-detail";
import { getSessionNow } from "@/hooks/use-live-now";
import { DAY_MS } from "@/lib/memory-scheduler";
import { emptyTodayModel } from "@/lib/memory-today";
import type { PassagePiece } from "@/lib/passage-pieces";

import type { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { EsvChapterData, EsvVerse } from "../../shared/esv-api";

type InMemoryVerse = FunctionReturnType<
  typeof api.verseMemory.listInMemory
>[number];
type DueVerse = Extract<
  FunctionReturnType<typeof api.verseMemory.dueQueue>[number],
  { kind: "verse" }
>;
type DuePassage = FunctionReturnType<
  typeof api.passageMemory.dueForLearning
>[number];
type SignedInUser = NonNullable<FunctionReturnType<typeof api.users.getMe>>;
type TutorialStatus = FunctionReturnType<
  typeof api.userSettings.getTutorialStatus
>;
type OnboardingStatus = NonNullable<
  FunctionReturnType<typeof api.onboarding.getOnboardingStatus>
>;
type PackMember = FunctionReturnType<typeof api.packs.resolveMembers>[number];
type Pack = NonNullable<FunctionReturnType<typeof api.packs.get>>;
type ListedPack = FunctionReturnType<typeof api.packs.listMine>["page"][number];
type MemoryStats = FunctionReturnType<typeof api.verseMemory.memoryStats>;
type TodayModel = FunctionReturnType<typeof api.memoryHome.today>;
type PassageGoal = Extract<TodayModel["goals"][number], { kind: "passage" }>;
type PackGoal = Extract<TodayModel["goals"][number], { kind: "pack" }>;

/** A pack as `packs.get` returns it. */
export function packRow(id: string, extra: Partial<Pack> = {}): Pack {
  return {
    _id: id as Id<"packs">,
    name: "Test pack",
    kind: "custom",
    scope: undefined,
    passageRange: undefined,
    createdAt: 0,
    lastOpenedAt: 0,
    ...extra,
  };
}

/** A pack of two verses as `packs.listMine` lists it. */
export function listedPack(
  id: string,
  name: string,
  extra: Partial<ListedPack> = {},
): ListedPack {
  return {
    _id: id as Id<"packs">,
    name,
    kind: "custom",
    scope: undefined,
    passageRange: undefined,
    lastOpenedAt: 1,
    summary: {
      kind: "pack",
      verseCount: 2,
      learned: 0,
      mastered: 0,
      today: 0,
    },
    ...extra,
  };
}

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

/** A verse up for review as `verseMemory.dueQueue` returns it. */
export function dueVerse(
  book: string,
  chapter: number,
  verse: number,
  extra: Partial<DueVerse> = {},
): DueVerse {
  const { verseRefId, memory } = inMemoryVerse(book, chapter, verse, {
    status: "reviewing",
    learnStage: 3,
  });
  return {
    ...memory,
    kind: "verse",
    _id: `memory_${verseRefId}` as Id<"verseMemory">,
    verseRefId,
    book,
    chapter,
    startVerse: verse,
    endVerse: verse,
    createdAt: 0,
    ...extra,
  };
}

/** A passage with work today as `passageMemory.dueForLearning` returns it. */
export function duePassage(
  packId: string,
  packName: string,
  dueAt: number,
): DuePassage {
  return {
    kind: "pack",
    packId: packId as Id<"packs">,
    packName,
    dueAt,
    status: "learning",
    passageStatus: "building",
    learnStage: 0,
    stageReps: 0,
    ease: 2.3,
    intervalDays: 0,
    consecutiveCorrect: 0,
    lapses: 0,
    members: [],
  };
}

/** The viewer as `users.getMe` returns them. */
export function signedInUser(id = "user_1"): SignedInUser {
  return { id: id as Id<"users">, email: null, name: null, image: null };
}

/** `userSettings.getTutorialStatus`: tutorials done, default tag colors. */
export function tutorialStatus(): TutorialStatus {
  return {
    mainTutorialCompletedAt: 1,
    advancedSearchTutorialCompletedAt: 1,
    focusModeTutorialCompletedAt: 1,
    categoryColors: {},
  };
}

/** `onboarding.getOnboardingStatus`: tutorials done, nothing else yet. */
export function onboardingStatus(): OnboardingStatus {
  return {
    ...tutorialStatus(),
    milestones: {
      notesCount: 0,
      taggedNotesCount: 0,
      distinctTagCount: 0,
      hasInlineVerseLink: false,
      hasExplicitVerseLink: false,
      starterTagCount: 0,
    },
    hints: [],
  };
}

/** One verse of a pack as `packs.resolveMembers` returns it. */
export function packMember(
  book: string,
  chapter: number,
  verses: number | [start: number, end: number],
  extra: Partial<PackMember> = {},
): PackMember {
  const { verseRefId, startVerse, endVerse, memory } = inMemoryVerse(
    book,
    chapter,
    verses,
  );
  return {
    verseRefId,
    book,
    chapter,
    startVerse,
    endVerse,
    ...memory,
    stageReps: 0,
    isDue: false,
    ...extra,
  };
}

/** Romans 8:28 as `verseMemory.verseDetail` returns it: Memorized, not due. */
export function verseDetail(
  now: number,
  overrides: Partial<VerseDetailData> = {},
): VerseDetailData {
  return {
    verseRefId: "v1" as VerseDetailData["verseRefId"],
    book: "Romans",
    chapter: 8,
    startVerse: 28,
    endVerse: 28,
    isHearted: true,
    heartedAt: now - 30 * DAY_MS,
    inMemory: true,
    isDue: false,
    status: "reviewing",
    learnStage: 3,
    stageReps: 0,
    ease: 2.5,
    intervalDays: 8,
    dueAt: now + 3 * DAY_MS,
    lapses: 0,
    consecutiveCorrect: 4,
    lastReviewedAt: now - 8 * DAY_MS,
    startedOverAt: undefined,
    attempts: [
      {
        quality: "exact",
        accuracy: 98,
        stage: 3,
        mode: "review",
        createdAt: now - 8 * DAY_MS,
      },
      {
        quality: "exact",
        accuracy: 94,
        stage: 3,
        mode: "learn",
        createdAt: now - 12 * DAY_MS,
      },
    ],
    difficulty: {
      attemptCount: 2,
      averageAccuracy: 96,
      worstAccuracy: 94,
      hardestStage: 3,
    },
    ...overrides,
  };
}

/** `verseMemory.memoryStats`:nothing in Memory unless the test says so. */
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

/** `memoryHome.today`: nothing in Memory unless the test says so. */
export function todayModel(extra: Partial<TodayModel> = {}): TodayModel {
  return { ...emptyTodayModel<Id<"packs">, Id<"verseRefs">>(), ...extra };
}

/** Psalm 16 on Today: verses 5–6 are its work for the day. */
export function passageGoal(
  now: number,
  extra: Partial<PassageGoal> = {},
): PassageGoal {
  return {
    kind: "passage",
    packId: "psalm16" as Id<"packs">,
    title: "Psalm 16",
    verseCount: 11,
    learnedVerses: 4,
    pieceStates: [
      { verses: 4, state: "learned", today: false },
      { verses: 2, state: "learning", today: true },
      { verses: 5, state: "upNext", today: false },
    ],
    status: "building",
    hasWorkToday: true,
    todayStep: {
      label: "Read verses 5–6, then type them with first letters",
      ladderDay: 1,
    },
    masteryFraction: 0,
    nextDueAt: now,
    createdAt: now - 10 * DAY_MS,
    lastActivityAt: now - DAY_MS,
    lastPracticedAt: now - DAY_MS,
    ...extra,
  };
}

/** The Merced Team pack on Today, with two reviews due. */
export function packGoal(now: number, extra: Partial<PackGoal> = {}): PackGoal {
  return {
    kind: "pack",
    packId: "merced" as Id<"packs">,
    title: "Merced Team",
    verseCount: 9,
    learned: 5,
    learning: 2,
    upNext: 2,
    mastered: 0,
    masteryFraction: 0.22,
    reviewsDue: [
      { verseRefId: "luke" as Id<"verseRefs">, label: "Luke 9:23–24" },
      { verseRefId: "matt" as Id<"verseRefs">, label: "Matthew 6:33" },
    ],
    learningToday: 0,
    hasWorkToday: true,
    nextDueAt: now,
    createdAt: now - 30 * DAY_MS,
    lastActivityAt: now - DAY_MS,
    lastPracticedAt: now - DAY_MS,
    memberLabels: ["Luke 9:23–24", "Matthew 6:33"],
    ...extra,
  };
}

/** One verse of Psalm 23 as a passage piece. */
export function piece(
  index: number,
  attachment: PassagePiece["attachment"],
  extra?: Partial<PassagePiece>,
): PassagePiece {
  return {
    index,
    book: "Psalms",
    chapter: 23,
    startVerse: index + 1,
    endVerse: index + 1,
    sectionIndex: extra?.sectionIndex ?? 0,
    attachment,
    learnStage: extra?.learnStage ?? 0,
    stageReps: extra?.stageReps ?? 0,
    ...extra,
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

/** One verse of ESV text. */
export function esvVerse(
  number: number,
  text: string,
  extra?: Pick<EsvVerse, "heading" | "subheading">,
): EsvVerse {
  return { number, text, ...extra };
}

/** Eleven words in one sentence, long enough to be a learning step alone. */
export const ELEVEN_WORDS =
  "one two three four five six seven eight nine ten eleven.";

/** Verses 1 to `endVerse`, each made by `verseFor`. */
export function sequentialVerses(
  endVerse: number,
  verseFor: (number: number) => EsvVerse,
): EsvVerse[] {
  return Array.from({ length: endVerse }, (_, index) => verseFor(index + 1));
}
