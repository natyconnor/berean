import { verseRefKey } from "../../../shared/verse-ref-key";
import { compareBibleOrder } from "./books";
import { verseLabel } from "./links";
import type { YearInReviewClock } from "./context";
import type { MemoryModel } from "./memory-stats";
import { stampedParts, type StampedInstant } from "./stamp";
import {
  verseKey,
  type YearInReviewHeart,
  type YearInReviewHighlight,
  type YearInReviewLink,
  type YearInReviewNote,
  type YearInReviewRef,
  type YearInReviewVerseMemory,
} from "./types";
import { dayLabel } from "./year-range";

export type ActivityKind = "note" | "highlight" | "heart" | "memory" | "link";

export type VerseOfYear = {
  book: string;
  chapter: number;
  verse: number;
  label: string;
  kinds: ActivityKind[];
  days: number;
  notes: number;
  links: number;
  memorizedAt: number | null;
  memoryTries: number;
  /** Short evidence chips, e.g. "3 notes", "Highlighted". */
  evidence: string[];
};

/** Verse-level refs only: whole-chapter refs and long ranges are skipped. */
function versesOf(ref: YearInReviewRef, maxSpan = 6): number[] {
  if (ref.scope === "chapter") return [];
  if (ref.endVerse - ref.startVerse + 1 > maxSpan) return [];
  const out: number[] = [];
  for (let v = ref.startVerse; v <= ref.endVerse; v++) out.push(v);
  return out;
}

type Row = {
  book: string;
  chapter: number;
  verse: number;
  kinds: Set<ActivityKind>;
  days: Set<number>;
  notes: number;
  /** Keys of what it's linked to: two links to one verse count once. */
  linkedTo: Set<string>;
  memorizedAt: number | null;
  memorizedStamp?: StampedInstant;
  memoryTries: number;
};

/** Stamp of the try `memorizedAt` came from; else leftover instant (legacy/viewer). */
function stampOfMemorized(
  verse: YearInReviewVerseMemory,
  memorizedAt: number,
): StampedInstant {
  const hit = verse.tries.find((t) => t.t === memorizedAt);
  if (hit) return hit;
  if (memorizedAt === verse.firstReviewBeforeYearAt) {
    return {
      t: memorizedAt,
      localDate: verse.firstReviewBeforeYearLocalDate,
      timeZone: verse.firstReviewBeforeYearTimeZone,
    };
  }
  if (memorizedAt === verse.lastTryBeforeYearAt) {
    return {
      t: memorizedAt,
      localDate: verse.lastTryBeforeYearLocalDate,
      timeZone: verse.lastTryBeforeYearTimeZone,
    };
  }
  return { t: memorizedAt };
}

/**
 * The verse with the most kinds of activity this year (notes, highlights,
 * hearts, Memory, links), then the most distinct days.
 */
export function findVerseOfYear(
  input: {
    notes: readonly YearInReviewNote[];
    highlights: readonly YearInReviewHighlight[];
    hearts: readonly YearInReviewHeart[];
    links: readonly YearInReviewLink[];
    memory: MemoryModel;
  },
  clock: YearInReviewClock,
): VerseOfYear | null {
  const rows = new Map<string, Row>();
  const touch = (
    book: string,
    chapter: number,
    verse: number,
    kind: ActivityKind,
    item: StampedInstant,
  ) => {
    const key = verseKey(book, chapter, verse);
    let row = rows.get(key);
    if (!row) {
      row = {
        book,
        chapter,
        verse,
        kinds: new Set(),
        days: new Set(),
        notes: 0,
        linkedTo: new Set(),
        memorizedAt: null,
        memoryTries: 0,
      };
      rows.set(key, row);
    }
    row.kinds.add(kind);
    const p = stampedParts(item, clock.timeZone);
    if (p.year === clock.year && p.dayOfYear >= 0 && p.dayOfYear < clock.days) {
      row.days.add(p.dayOfYear);
    }
    return row;
  };
  for (const n of input.notes) {
    const seen = new Set<string>();
    for (const r of n.refs) {
      for (const v of versesOf(r)) {
        const k = verseKey(r.book, r.chapter, v);
        if (seen.has(k)) continue;
        seen.add(k);
        touch(r.book, r.chapter, v, "note", n).notes += 1;
      }
    }
  }
  for (const h of input.highlights)
    touch(h.book, h.chapter, h.verse, "highlight", h);
  for (const h of input.hearts) {
    for (const v of versesOf(h.ref))
      touch(h.ref.book, h.ref.chapter, v, "heart", h);
  }
  for (const l of input.links) {
    for (const [r, other] of [
      [l.a, l.b],
      [l.b, l.a],
    ] as const) {
      for (const v of versesOf(r))
        touch(r.book, r.chapter, v, "link", l).linkedTo.add(verseRefKey(other));
    }
  }
  for (const h of input.memory.activeVerses) {
    const r = h.verse.ref;
    for (const v of versesOf(r)) {
      for (const t of h.verse.tries) {
        const p = stampedParts(t, clock.timeZone);
        if (p.year !== clock.year) continue;
        const row = touch(r.book, r.chapter, v, "memory", t);
        row.memoryTries += 1;
        if (h.memorizedThisYear && h.memorizedAt !== null) {
          row.memorizedAt = h.memorizedAt;
          row.memorizedStamp = stampOfMemorized(h.verse, h.memorizedAt);
        }
      }
    }
  }
  const ranked = [...rows.values()].sort(
    (a, b) =>
      b.kinds.size - a.kinds.size ||
      b.days.size - a.days.size ||
      compareBibleOrder(a, b),
  );
  const top = ranked[0];
  if (!top) return null;
  const evidence: string[] = [];
  if (top.notes)
    evidence.push(`${top.notes} note${top.notes === 1 ? "" : "s"}`);
  if (top.kinds.has("highlight")) evidence.push("Highlighted");
  if (top.kinds.has("heart")) evidence.push("Hearted");
  if (top.memorizedAt !== null) {
    const p = stampedParts(
      top.memorizedStamp ?? { t: top.memorizedAt },
      clock.timeZone,
    );
    evidence.push(`Memorized ${dayLabel(p.year, p.dayOfYear)}`);
  } else if (top.memoryTries) {
    evidence.push(
      `Practiced ${top.memoryTries} time${top.memoryTries === 1 ? "" : "s"}`,
    );
  }
  const links = top.linkedTo.size;
  if (links) evidence.push(`Linked to ${links} verse${links === 1 ? "" : "s"}`);
  return {
    book: top.book,
    chapter: top.chapter,
    verse: top.verse,
    label: verseLabel(top),
    kinds: [...top.kinds],
    days: top.days.size,
    notes: top.notes,
    links,
    memorizedAt: top.memorizedAt,
    memoryTries: top.memoryTries,
    evidence,
  };
}
