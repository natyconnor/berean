import { useMemo } from "react";

import { pieceReference } from "@/components/memory/passage/passage-session-model";
import { passageVersesIn } from "@/components/memory/passage/use-passage-review";
import { useEsvCompositePassage } from "@/hooks/use-esv-composite-passage";
import type { PassagePiece } from "@/lib/passage-pieces";
import { countVerseWords } from "@/lib/verse-hint";

export type PassageText = ReturnType<typeof usePassageText>;

/**
 * A passage session's text, by piece and verse by verse. A Learning passage's
 * Refresh loads only the learned pieces it covers: `loadOnly` of them. They
 * are the rope, a prefix, so segments still line up with `pieces` by index.
 */
export function usePassageText(
  pieces: readonly PassagePiece[],
  loadOnly?: number,
) {
  const references = useMemo(() => pieces.map(pieceReference), [pieces]);
  const { segments, loading, error, retry } = useEsvCompositePassage(
    loadOnly === undefined ? references : references.slice(0, loadOnly),
    { enabled: pieces.length > 0 },
  );
  const pieceTexts = useMemo(
    () => pieces.map((_, index) => segments[index]?.text ?? ""),
    [pieces, segments],
  );
  // The same text verse by verse, so each verse is scored and hinted on its
  // own even inside a multi-verse piece.
  const verses = useMemo(() => passageVersesIn(segments), [segments]);
  const wordCounts = useMemo(
    () => pieceTexts.map((text) => countVerseWords(text)),
    [pieceTexts],
  );
  const ready = segments.length === pieces.length && !loading && error === null;

  return {
    /** Every piece's reference, loaded or not. */
    references,
    segments,
    pieceTexts,
    verses,
    /** Words in each piece, once the whole passage has loaded. */
    wordCounts: ready ? wordCounts : undefined,
    /** The whole passage has loaded. */
    ready,
    loading,
    error,
    retry,
  };
}
