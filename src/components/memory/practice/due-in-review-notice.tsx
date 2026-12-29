import type { JSX } from "react";

import { InternalLink } from "@/components/memory/internal-link";
import { dueInReviewLine } from "@/lib/memory-copy";
import type { DueInReview } from "@/lib/memory-session";

/** Above a Practice session that left out due verses: how many, and a way there. */
export function DueInReviewNotice({
  count,
  reviewHref,
}: DueInReview): JSX.Element | null {
  if (count === 0) return null;
  return (
    <p className="mb-5 text-sm text-muted-foreground">
      {dueInReviewLine(count)}{" "}
      <InternalLink
        href={reviewHref}
        className="font-medium text-primary hover:underline"
      >
        Go to Review
      </InternalLink>
    </p>
  );
}
