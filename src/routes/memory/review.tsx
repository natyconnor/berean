import { createFileRoute } from "@tanstack/react-router";

import { MemoryReviewPage } from "@/components/routes/memory-review-page";
import { validateMemoryVerseSearch } from "@/lib/memory-verse-search";

export const Route = createFileRoute("/memory/review")({
  validateSearch: validateMemoryVerseSearch,
  component: MemoryReviewPage,
});
