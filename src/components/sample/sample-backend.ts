import type { ConvexReactClient } from "convex/react";
import {
  getFunctionName,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
} from "convex/server";
import { ConvexError, convexToJson, type Value } from "convex/values";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { noteBodyToPlainText } from "@/lib/note-inline-content";
import { normalizeTags } from "@/lib/tag-utils";
import type { VerseRef } from "@/lib/verse-ref-utils";
import {
  isSampleEsvQuery,
  SAMPLE_CHAPTER,
} from "../../../shared/sample-chapter";
import {
  changeSampleWork,
  EXAMPLE_TAG,
  readSampleWork,
  subscribeSampleWork,
  type SampleNote,
  type SampleWork,
} from "./sample-work";

type Query = FunctionReference<"query">;
type Mutation = FunctionReference<"mutation">;
type Handler<Args, Result> = [name: string, run: (args: Args) => Result];

function query<Ref extends Query>(
  reference: Ref,
  run: (work: SampleWork, args: FunctionArgs<Ref>) => FunctionReturnType<Ref>,
): Handler<never, unknown> {
  return [
    getFunctionName(reference),
    (args: FunctionArgs<Ref>): unknown => run(readSampleWork(), args),
  ];
}

function mutation<Ref extends Mutation>(
  reference: Ref,
  run: (args: FunctionArgs<Ref>) => FunctionReturnType<Ref>,
): Handler<never, unknown> {
  return [getFunctionName(reference), run];
}

function newId(): string {
  return `sample-${crypto.randomUUID()}`;
}

function isSampleChapter(args: { book: string; chapter: number }): boolean {
  return (
    args.book === SAMPLE_CHAPTER.book && args.chapter === SAMPLE_CHAPTER.chapter
  );
}

function requireText(content: string): void {
  if (content.trim().length === 0) {
    throw new ConvexError("Note content is required");
  }
}

function toNoteEntry(note: SampleNote) {
  return {
    verseRef: note.verseRef,
    notes: [
      {
        _id: note.id as Id<"notes">,
        content: noteBodyToPlainText(note.body),
        body: note.body,
        tags: note.tags,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      },
    ],
  };
}

/**
 * The queries the reader asks, answered like the server would. Any other one
 * stays loading, which every caller already handles: tag colors, for example,
 * use their defaults.
 */
const QUERIES = new Map<string, (args: never) => unknown>([
  query(api.users.getMe, () => null),
  query(api.noteVerseLinks.getNotesForChapter, (work, args) =>
    isSampleChapter(args) ? work.notes.map(toNoteEntry) : [],
  ),
  query(api.noteDrafts.listForChapter, (work, args) =>
    isSampleChapter(args)
      ? [...work.drafts]
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map(({ verseRef, noteId, ...draft }) => ({
            ...draft,
            ...verseRef,
            _id: draft.clientKey as Id<"noteDrafts">,
            ...(noteId ? { noteId: noteId as Id<"notes"> } : {}),
            content: noteBodyToPlainText(draft.body),
          }))
      : [],
  ),
  query(api.tags.listCatalog, (work) =>
    [...new Set(work.notes.flatMap((note) => note.tags))]
      .filter((tag) => tag !== EXAMPLE_TAG)
      .sort((a, b) => a.localeCompare(b))
      .map((tag) => ({ tag, label: tag, source: "custom" as const })),
  ),
  query(api.highlights.getForChapter, (work, args) =>
    isSampleChapter(args)
      ? work.highlights.map(({ id, ...highlight }) => ({
          _id: id as Id<"highlights">,
          book: SAMPLE_CHAPTER.book,
          chapter: SAMPLE_CHAPTER.chapter,
          ...highlight,
        }))
      : [],
  ),
  query(api.savedVerses.listForChapter, (work, args) =>
    isSampleChapter(args)
      ? work.hearts.map(({ id, ...heart }) => ({
          _id: id as Id<"savedVerses">,
          verseRefId: id as Id<"verseRefs">,
          book: SAMPLE_CHAPTER.book,
          chapter: SAMPLE_CHAPTER.chapter,
          ...heart,
          stopsMemorizing: false,
        }))
      : [],
  ),
]);

const MUTATIONS = new Map<string, (args: never) => unknown>([
  mutation(api.notes.create, ({ body, tags, verseRef }) => {
    if (!body || !verseRef)
      throw new Error("The sample needs a body and verse");
    requireText(noteBodyToPlainText(body));
    const id = newId();
    const now = Date.now();
    const note: SampleNote = {
      id,
      body,
      tags: normalizeTags(tags),
      verseRef,
      createdAt: now,
      updatedAt: now,
    };
    changeSampleWork((work) => ({ ...work, notes: [...work.notes, note] }));
    return id as Id<"notes">;
  }),
  mutation(api.notes.update, ({ id, body, tags, verseRef }) => {
    if (body) requireText(noteBodyToPlainText(body));
    changeSampleWork((work) => ({
      ...work,
      notes: work.notes.map((note) =>
        note.id === id ? editedNote(note, { body, tags, verseRef }) : note,
      ),
    }));
    return null;
  }),
  mutation(api.notes.remove, ({ id }) => {
    changeSampleWork((work) => ({
      ...work,
      notes: work.notes.filter((note) => note.id !== id),
      drafts: work.drafts.filter((draft) => draft.noteId !== id),
    }));
    return null;
  }),
  mutation(api.noteDrafts.upsert, (args) => {
    const { clientKey, noteId, body, verseRef } = args;
    const isEmpty = noteBodyToPlainText(body).trim().length === 0;
    changeSampleWork((work) => {
      const now = Date.now();
      const existing = work.drafts.find((row) => row.clientKey === clientKey);
      const others = work.drafts.filter((row) => row !== existing);
      if (isEmpty) return { ...work, drafts: others };
      const draft = {
        clientKey,
        ...(noteId ? { noteId } : {}),
        body,
        tags: normalizeTags(args.tags),
        verseRef,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      return { ...work, drafts: [...others, draft] };
    });
    return isEmpty ? null : (clientKey as Id<"noteDrafts">);
  }),
  mutation(api.noteDrafts.remove, ({ clientKey }) => {
    // Every editor asks for this as it closes, often with nothing to delete.
    const { drafts } = readSampleWork();
    if (drafts.some((draft) => draft.clientKey === clientKey)) {
      changeSampleWork((work) => ({
        ...work,
        drafts: work.drafts.filter((draft) => draft.clientKey !== clientKey),
      }));
    }
    return null;
  }),
  mutation(api.highlights.create, (args) => {
    const { verse, startOffset, endOffset, color } = args;
    const id = newId();
    const highlight = { id, verse, startOffset, endOffset, color };
    changeSampleWork((work) => ({
      ...work,
      highlights: [...work.highlights, { ...highlight, createdAt: Date.now() }],
    }));
    return id as Id<"highlights">;
  }),
  mutation(api.highlights.remove, ({ id }) => {
    changeSampleWork((work) => ({
      ...work,
      highlights: work.highlights.filter((highlight) => highlight.id !== id),
    }));
    return null;
  }),
  mutation(api.highlights.updateColor, ({ id, color }) => {
    changeSampleWork((work) => ({
      ...work,
      highlights: work.highlights.map((highlight) =>
        highlight.id === id ? { ...highlight, color } : highlight,
      ),
    }));
    return null;
  }),
  mutation(api.savedVerses.toggle, ({ startVerse, endVerse }) => {
    const existing = readSampleWork().hearts.find(
      (heart) => heart.startVerse === startVerse && heart.endVerse === endVerse,
    );
    changeSampleWork((work) => ({
      ...work,
      hearts: existing
        ? work.hearts.filter((heart) => heart.id !== existing.id)
        : [
            ...work.hearts,
            { id: newId(), startVerse, endVerse, createdAt: Date.now() },
          ],
    }));
    return existing ? "removed" : "added";
  }),
]);

/** Editing our example makes the note theirs, without its example tag. */
function editedNote(
  { isExample, ...note }: SampleNote,
  changes: {
    body?: SampleNote["body"];
    tags?: string[];
    verseRef?: VerseRef;
  },
): SampleNote {
  const now = Date.now();
  const tags = changes.tags ? normalizeTags(changes.tags) : note.tags;
  return {
    ...note,
    body: changes.body ?? note.body,
    tags: isExample ? tags.filter((tag) => tag !== EXAMPLE_TAG) : tags,
    verseRef: changes.verseRef ?? note.verseRef,
    createdAt: isExample ? now : note.createdAt,
    updatedAt: now,
  };
}

/** `shared/esv-query.ts` writes "Romans 8", or a bare book for one chapter. */
function otherChapterMessage(esvQuery: string): string {
  return `Sign in to read ${esvQuery}.`;
}

const ALWAYS_CONNECTED = { isWebSocketConnected: true };

/**
 * Stands in for the Convex client under the sample chapter, so the reader
 * runs there unchanged: what it saves goes to this browser instead of an
 * account. Only the Bible text comes from `server`.
 *
 * It has the parts of `ConvexReactClient` that Convex's hooks call.
 */
export function createSampleBackend(
  server: Pick<ConvexReactClient, "action">,
): ConvexReactClient {
  // Hooks compare results by identity, so give the same one back until the
  // work changes.
  let results = new Map<string, unknown>();
  let resultsFor: SampleWork | null = null;

  function resultOf(name: string, args: Record<string, Value>): unknown {
    const run = QUERIES.get(name);
    if (!run) return undefined;
    const work = readSampleWork();
    if (work !== resultsFor) {
      results = new Map();
      resultsFor = work;
    }
    const key = `${name} ${JSON.stringify(convexToJson(args))}`;
    if (!results.has(key)) results.set(key, run(args as never));
    return results.get(key);
  }

  const backend = {
    watchQuery: (reference: Query, args: Record<string, Value> = {}) => ({
      onUpdate: subscribeSampleWork,
      localQueryResult: () => resultOf(getFunctionName(reference), args),
      journal: () => undefined,
    }),
    mutation: async (reference: Mutation, args: Record<string, Value>) => {
      const name = getFunctionName(reference);
      const run = MUTATIONS.get(name);
      if (!run) throw new Error(`The sample chapter can't run ${name}`);
      return Promise.resolve(run(args as never));
    },
    action: async (
      reference: FunctionReference<"action">,
      args: Record<string, Value>,
    ) => {
      const name = getFunctionName(reference);
      if (name !== getFunctionName(api.esv.getPassage)) {
        throw new Error(`The sample chapter can't run ${name}`);
      }
      const { query: esvQuery } = args as FunctionArgs<
        typeof api.esv.getPassage
      >;
      if (!isSampleEsvQuery(esvQuery)) {
        throw new ConvexError(otherChapterMessage(esvQuery));
      }
      return await server.action(api.sampleChapter.getText, {
        query: esvQuery,
      });
    },
    connectionState: () => ALWAYS_CONNECTED,
    subscribeToConnectionState: () => () => {},
  };
  return backend as unknown as ConvexReactClient;
}
