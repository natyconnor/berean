import { createFileRoute } from "@tanstack/react-router";

import { MemoryPracticePage } from "@/components/routes/memory-practice-page";
import { validateMemoryVerseSearch } from "@/lib/memory-verse-search";

export const Route = createFileRoute("/memory/practice")({
  validateSearch: validateMemoryVerseSearch,
  component: MemoryPracticePage,
});
