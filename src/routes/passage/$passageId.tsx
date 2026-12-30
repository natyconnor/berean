import { createFileRoute } from "@tanstack/react-router";
import { PassagePage } from "@/components/routes/passage-page";
import { parsePositiveInt } from "@/lib/memory-verse-search";

type PassageSearchSource = "search";

interface PassageSearchState {
  startVerse?: number;
  endVerse?: number;
  source?: PassageSearchSource;
}

function validatePassageSearch(
  search: Record<string, unknown>,
): PassageSearchState {
  const startVerse = parsePositiveInt(search.startVerse);
  const endVerseCandidate = parsePositiveInt(search.endVerse);
  const hasRange = typeof startVerse === "number";
  const endVerse =
    hasRange && typeof endVerseCandidate === "number"
      ? Math.max(startVerse, endVerseCandidate)
      : hasRange
        ? startVerse
        : undefined;
  const source: PassageSearchSource | undefined =
    search.source === "search" ? "search" : undefined;

  return {
    startVerse: hasRange ? startVerse : undefined,
    endVerse,
    source,
  };
}

export const Route = createFileRoute("/passage/$passageId")({
  validateSearch: validatePassageSearch,
  component: PassagePage,
});
