import { MemoryPackSessionPage } from "@/components/routes/memory-pack-practice-page";
import { Route } from "@/routes/memory_.$packId.review";

import type { Id } from "../../../convex/_generated/dataModel";

export function MemoryPackReviewPage() {
  const { packId } = Route.useParams();
  const { return: returnTo, refresh } = Route.useSearch();

  return (
    <MemoryPackSessionPage
      kind="review"
      packId={packId as Id<"packs">}
      returnTo={returnTo}
      refresh={refresh}
    />
  );
}
