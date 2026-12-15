import { createFileRoute } from "@tanstack/react-router";
import { YearInReviewPage } from "@/components/routes/year-in-review-page";
import { YearInReviewFeatureGate } from "@/components/routes/year-in-review-feature-gate";
import {
  parseYearInReviewSearch,
  type YearInReviewSearch,
} from "@/lib/year-in-review/search";

export const Route = createFileRoute("/year-in-review")({
  validateSearch: (search: Record<string, unknown>): YearInReviewSearch =>
    parseYearInReviewSearch(search),
  component: () => (
    <YearInReviewFeatureGate>
      <YearInReviewPage />
    </YearInReviewFeatureGate>
  ),
});
