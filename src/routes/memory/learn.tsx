import { createFileRoute } from "@tanstack/react-router";

import { MemoryLearnPage } from "@/components/routes/memory-learn-page";
import { validateMemoryVerseSearch } from "@/lib/memory-verse-search";

export const Route = createFileRoute("/memory/learn")({
  validateSearch: validateMemoryVerseSearch,
  component: MemoryLearnPage,
});
