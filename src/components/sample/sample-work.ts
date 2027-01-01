import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "@/lib/browser-storage";
import {
  createVerseRefSegment,
  type NoteBody,
} from "@/lib/note-inline-content";
import { formatVerseRef, type VerseRef } from "@/lib/verse-ref-utils";
import {
  SAMPLE_CHAPTER,
  SAMPLE_EXAMPLE_LINK,
} from "../../../shared/sample-chapter";

/**
 * What a visitor writes in the sample chapter, kept in this browser
 * (localStorage) until they sign in (`bring-over-sample-work.tsx`).
 */
export interface SampleWork {
  notes: SampleNote[];
  drafts: SampleDraft[];
  highlights: SampleHighlight[];
  hearts: SampleHeart[];
}

export interface SampleNote {
  id: string;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  createdAt: number;
  updatedAt: number;
  /** Ours, not theirs: never brought over. Editing it makes it theirs. */
  isExample?: true;
}

export interface SampleDraft {
  clientKey: string;
  /** The note being edited. Left out for a new note. */
  noteId?: string;
  body: NoteBody;
  tags: string[];
  verseRef: VerseRef;
  createdAt: number;
  updatedAt: number;
}

export interface SampleHighlight {
  id: string;
  verse: number;
  startOffset: number;
  endOffset: number;
  color: string;
  createdAt: number;
}

export interface SampleHeart {
  id: string;
  startVerse: number;
  endVerse: number;
  createdAt: number;
}

const STORAGE_KEY = "berean:sample-work";

export const EXAMPLE_TAG = "example";

const EXAMPLE_NOTE: SampleNote = {
  id: "sample-example",
  isExample: true,
  body: {
    version: 1,
    segments: [
      { type: "text", text: "John opens with the same words as " },
      createVerseRefSegment(
        SAMPLE_EXAMPLE_LINK,
        formatVerseRef(SAMPLE_EXAMPLE_LINK),
      ),
      { type: "text", text: ". He’s taking us back to creation." },
    ],
  },
  tags: [EXAMPLE_TAG],
  verseRef: {
    book: SAMPLE_CHAPTER.book,
    chapter: SAMPLE_CHAPTER.chapter,
    startVerse: 1,
    endVerse: 1,
  },
  createdAt: 0,
  updatedAt: 0,
};

const UNTOUCHED: SampleWork = {
  notes: [EXAMPLE_NOTE],
  drafts: [],
  highlights: [],
  hearts: [],
};

function parseWork(text: string): SampleWork {
  try {
    const parsed = JSON.parse(text) as Partial<SampleWork> | null;
    const list = <T>(value: T[] | undefined): T[] =>
      Array.isArray(value) ? value : [];
    return {
      notes: list(parsed?.notes),
      drafts: list(parsed?.drafts),
      highlights: list(parsed?.highlights),
      hearts: list(parsed?.hearts),
    };
  } catch {
    return UNTOUCHED;
  }
}

let lastRead: { text: string; work: SampleWork } | null = null;

/** The same object until the saved work changes. Don't change it. */
export function readSampleWork(): SampleWork {
  const text = readStorageItem("local", STORAGE_KEY);
  if (text === null) return UNTOUCHED;
  if (lastRead?.text !== text) lastRead = { text, work: parseWork(text) };
  return lastRead.work;
}

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

/** Another tab changed it. A null key means all storage was cleared. */
function onStorage(event: StorageEvent): void {
  if (event.key === STORAGE_KEY || event.key === null) notify();
}

export function subscribeSampleWork(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Throws when the browser won't save it, so the reader can say so. */
export function changeSampleWork(
  change: (work: SampleWork) => SampleWork,
): void {
  const next = change(readSampleWork());
  if (!writeStorageItem("local", STORAGE_KEY, JSON.stringify(next))) {
    throw new Error("The browser didn't save the sample work");
  }
  notify();
}

export function clearSampleWork(): void {
  removeStorageItem("local", STORAGE_KEY);
  notify();
}

/** Without the example, or null when there is nothing of the visitor's. */
export function visitorWork(work: SampleWork): SampleWork | null {
  const notes = work.notes.filter((note) => !note.isExample);
  const isEmpty =
    notes.length === 0 &&
    work.drafts.length === 0 &&
    work.highlights.length === 0 &&
    work.hearts.length === 0;
  return isEmpty ? null : { ...work, notes };
}
