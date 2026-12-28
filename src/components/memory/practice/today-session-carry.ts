import { useState } from "react";

import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "@/lib/browser-storage";
import { NO_GROUP_DONE, type TodayGroupDone } from "@/lib/memory-today-session";
import type { ReviewSessionAttempt } from "@/lib/review-session-attempts";

import type { SessionCompleteVerse } from "./session-complete";

/**
 * What a Today session finished on earlier visits the same day, so leaving
 * and coming back keeps the count and the summary whole. One record per
 * session scope (all of today, one pack, or one half), kept in localStorage.
 * A read or empty write for a different day leaves the stored record, so a
 * wrong device clock cannot wipe the real day's carry before check-in.
 */
export interface TodaySessionCarry {
  /** Queue items finished, as counted in "Today · 4 of 12". */
  doneItems: number;
  /** The same items by queue group, for the rail's group counts. */
  groupDone: TodayGroupDone;
  /** Passages finished for the day, by title. */
  passages: string[];
  learned: SessionCompleteVerse[];
  attempts: ReviewSessionAttempt[];
}

export const EMPTY_TODAY_CARRY: TodaySessionCarry = {
  doneItems: 0,
  groupDone: NO_GROUP_DONE,
  passages: [],
  learned: [],
  attempts: [],
};

const KEY_PREFIX = "berean:today-session:";

type CarryRecord = TodaySessionCarry & { day: number };

export function hasTodayCarry(carry: TodaySessionCarry): boolean {
  return (
    carry.doneItems > 0 ||
    carry.passages.length > 0 ||
    carry.learned.length > 0 ||
    carry.attempts.length > 0
  );
}

/** Earlier work plus this visit's: passages once, a verse's latest step. */
export function mergeTodayCarry(
  earlier: TodaySessionCarry,
  later: TodaySessionCarry,
): TodaySessionCarry {
  const learned = new Map(earlier.learned.map((verse) => [verse.id, verse]));
  for (const verse of later.learned) learned.set(verse.id, verse);
  return {
    doneItems: earlier.doneItems + later.doneItems,
    groupDone: {
      passage: earlier.groupDone.passage + later.groupDone.passage,
      learning: earlier.groupDone.learning + later.groupDone.learning,
      review: earlier.groupDone.review + later.groupDone.review,
    },
    passages: [...new Set([...earlier.passages, ...later.passages])],
    learned: [...learned.values()],
    attempts: [...earlier.attempts, ...later.attempts],
  };
}

/**
 * The day this visit's work counts for: the day its first work was done, even
 * when the page is left open past midnight. Before that, the current day.
 */
export function useTodayWorkDay(dayKey: number, hasWork: boolean): number {
  const [work, setWork] = useState({ dayKey, started: hasWork });
  if (!work.started && (hasWork || work.dayKey !== dayKey)) {
    setWork({ dayKey, started: hasWork });
    return dayKey;
  }
  return work.dayKey;
}

/** Re-reads when `dayKey` changes, including the first server-clock gap. */
export function useTodayCarry(
  scope: string,
  dayKey: number,
): TodaySessionCarry {
  const [snapshot, setSnapshot] = useState(() => ({
    scope,
    dayKey,
    value: readTodayCarry(scope, dayKey),
  }));
  if (snapshot.scope !== scope || snapshot.dayKey !== dayKey) {
    const value = readTodayCarry(scope, dayKey);
    setSnapshot({ scope, dayKey, value });
    return value;
  }
  return snapshot.value;
}

export function readTodayCarry(
  scope: string,
  dayKey: number,
): TodaySessionCarry {
  const raw = readStorageItem("local", KEY_PREFIX + scope);
  if (!raw) return EMPTY_TODAY_CARRY;
  try {
    const record = toCarryRecord(JSON.parse(raw) as unknown);
    if (!record) {
      removeStorageItem("local", KEY_PREFIX + scope);
      return EMPTY_TODAY_CARRY;
    }
    if (record.day !== dayKey) return EMPTY_TODAY_CARRY;
    return {
      doneItems: record.doneItems,
      groupDone: record.groupDone,
      passages: record.passages,
      learned: record.learned,
      attempts: record.attempts,
    };
  } catch {
    return EMPTY_TODAY_CARRY;
  }
}

export function writeTodayCarry(
  scope: string,
  dayKey: number,
  carry: TodaySessionCarry,
): void {
  if (!hasTodayCarry(carry)) {
    const raw = readStorageItem("local", KEY_PREFIX + scope);
    if (raw) {
      try {
        const record = toCarryRecord(JSON.parse(raw) as unknown);
        if (record && record.day !== dayKey) return;
      } catch {
        // drop unreadable storage
      }
    }
    removeStorageItem("local", KEY_PREFIX + scope);
    return;
  }
  const record: CarryRecord = { day: dayKey, ...carry };
  // If storage is blocked or full, this visit still counts.
  writeStorageItem("local", KEY_PREFIX + scope, JSON.stringify(record));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasReference(value: Record<string, unknown>): boolean {
  const reference = value.reference;
  return (
    isRecord(reference) &&
    typeof reference.book === "string" &&
    typeof reference.chapter === "number" &&
    typeof reference.startVerse === "number" &&
    typeof reference.endVerse === "number"
  );
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.trunc(value))
    : 0;
}

function toCarryRecord(value: unknown): CarryRecord | null {
  if (!isRecord(value)) return null;
  const { day, doneItems, groupDone, passages, learned, attempts } = value;
  if (
    typeof day !== "number" ||
    typeof doneItems !== "number" ||
    !Array.isArray(passages) ||
    !Array.isArray(learned) ||
    !Array.isArray(attempts)
  ) {
    return null;
  }
  return {
    day,
    doneItems: count(doneItems),
    // Records from before the per-group counts read as none in each group.
    groupDone: isRecord(groupDone)
      ? {
          passage: count(groupDone.passage),
          learning: count(groupDone.learning),
          review: count(groupDone.review),
        }
      : NO_GROUP_DONE,
    passages: passages.filter(
      (title): title is string => typeof title === "string",
    ),
    learned: learned.filter(
      (verse): verse is SessionCompleteVerse =>
        isRecord(verse) &&
        typeof verse.id === "string" &&
        typeof verse.status === "string" &&
        typeof verse.learnStage === "number" &&
        hasReference(verse),
    ),
    attempts: attempts.filter(
      (attempt): attempt is ReviewSessionAttempt =>
        isRecord(attempt) &&
        typeof attempt.accuracy === "number" &&
        hasReference(attempt),
    ),
  };
}
