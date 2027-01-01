import { createFileRoute } from "@tanstack/react-router";
import { SamplePage } from "@/components/routes/sample-page";
import { parsePositiveInt } from "@/lib/memory-verse-search";

interface SampleSearchState {
  startVerse?: number;
  endVerse?: number;
}

function validateSampleSearch(
  search: Record<string, unknown>,
): SampleSearchState {
  const startVerse = parsePositiveInt(search.startVerse);
  if (startVerse === undefined) return {};
  const endVerse = parsePositiveInt(search.endVerse) ?? startVerse;
  return { startVerse, endVerse: Math.max(startVerse, endVerse) };
}

export const Route = createFileRoute("/sample")({
  validateSearch: validateSampleSearch,
  component: SamplePage,
});
