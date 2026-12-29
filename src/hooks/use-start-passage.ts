import { useAction, useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useState } from "react";

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  chapterKey,
  loadChapters,
  type FetchChaptersBatch,
} from "@/lib/load-chapters";
import type { VerseSpan } from "@/lib/hearted-verse-coverage";
import {
  piecesAllowPassageMode,
  rangeAllowsPassageMode,
} from "@/lib/passage-eligibility";
import {
  buildPassagePieces,
  type PassageChapterInput,
  type PassagePieceBase,
} from "@/lib/passage-pieces";
import type { PassageRange } from "@/lib/passage-range";
import { userFacingErrorMessage } from "@/lib/user-facing-error";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { enumerateScopeChapters } from "@/lib/scope-chapter-count";
import type { VerseScope } from "@/lib/verse-scope-match";
import { useSubmitLock } from "./use-submit-lock";

/** ESV text for every chapter of the scope, from the passage cache when warm. */
export async function loadChaptersForScope(
  fetchChaptersBatch: FetchChaptersBatch,
  scope: VerseScope,
): Promise<PassageChapterInput[]> {
  const chapters = enumerateScopeChapters(scope);
  const byChapter = await loadChapters(fetchChaptersBatch, chapters);

  return chapters.map(({ book, chapter }) => {
    const data = byChapter.get(chapterKey(book, chapter));
    if (!data) {
      throw new Error("Could not load every chapter for this passage");
    }
    return { book, chapter, verses: data.verses };
  });
}

export type PassagePiecesPlan =
  | {
      kind: "passage";
      pieces: PassagePieceBase[];
      /** The range narrowed to the first and last verse the text has. */
      range: PassageRange | null;
    }
  | { kind: "oneCard"; span: VerseSpan };

/**
 * Freeze a passage's pieces from its chapter text, trimmed to `range` when
 * set. Text that groups into a single learning piece is memorized as one
 * verse card instead (`piecesAllowPassageMode`). The ESV omits a few verses
 * (Matthew 17:21), so a range is narrowed to the verses the text has, and a
 * range that narrows below a passage is one card too.
 */
export function planPassagePieces(
  chapters: readonly PassageChapterInput[],
  range: PassageRange | null,
): PassagePiecesPlan {
  const pieces = buildPassagePieces(chapters, range);
  const first = pieces[0];
  const last = pieces[pieces.length - 1];
  if (!first || !last) {
    throw new Error("Could not load the verses for this passage");
  }
  const narrowed = range && {
    book: range.book,
    startChapter: first.chapter,
    startVerse: first.startVerse,
    endChapter: last.chapter,
    endVerse: last.endVerse,
  };
  if (
    first.chapter === last.chapter &&
    (!piecesAllowPassageMode(pieces.length) ||
      (narrowed !== null && !rangeAllowsPassageMode(narrowed)))
  ) {
    return {
      kind: "oneCard",
      span: {
        book: first.book,
        chapter: first.chapter,
        startVerse: first.startVerse,
        endVerse: last.endVerse,
      },
    };
  }
  return { kind: "passage", pieces, range: narrowed };
}

export type StartPassageDeps = {
  fetchChaptersBatch: FetchChaptersBatch;
  startPassage: (
    args: FunctionArgs<typeof api.passageMemory.start>,
  ) => Promise<FunctionReturnType<typeof api.passageMemory.start>>;
};

/**
 * Start passage mode for a scope pack: load its chapter text, freeze the
 * pieces (trimmed to the pack's `range`), and call `passageMemory.start`,
 * which writes the passage heart. Returns the passage (the existing one when
 * it had already started).
 */
export async function startPassageForPack(
  deps: StartPassageDeps,
  {
    packId,
    scope,
    range,
    now,
  }: {
    packId: Id<"packs">;
    scope: VerseScope;
    range: PassageRange | null;
    now: number;
  },
): Promise<FunctionReturnType<typeof api.passageMemory.start>> {
  const chapters = await loadChaptersForScope(deps.fetchChaptersBatch, scope);
  return await deps.startPassage({
    packId,
    pieces: buildPassagePieces(chapters, range),
    now,
    tzOffsetMinutes: new Date(now).getTimezoneOffset(),
    timeZone: getViewerTimeZone(),
  });
}

/**
 * Opt-in start for passage mode (see {@link startPassageForPack}).
 *
 * Call `start` only from an explicit click, not merely because the pack
 * opened.
 */
export function useStartPassage({
  packId,
  scope,
  range,
  now,
}: {
  packId: Id<"packs">;
  scope: VerseScope;
  range: PassageRange | null;
  now: number;
}): {
  start: () => void;
  pending: boolean;
  error: string | null;
} {
  const fetchChaptersBatch = useAction(api.esv.getChaptersBatch);
  const startPassage = useMutation(api.passageMemory.start);
  const { submit, pending } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const start = () =>
    submit(async () => {
      setError(null);
      try {
        await startPassageForPack(
          { fetchChaptersBatch, startPassage },
          { packId, scope, range, now },
        );
      } catch (caught) {
        setError(
          userFacingErrorMessage(
            caught,
            "Couldn't start passage learning. Please try again.",
          ),
        );
      }
    });

  return { start, pending, error };
}
