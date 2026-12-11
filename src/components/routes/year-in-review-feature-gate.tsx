import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";

import { isFeatureEnabled } from "@/lib/feature-flags";

export function YearInReviewFeatureGate({ children }: { children: ReactNode }) {
  if (!isFeatureEnabled("yearInReview")) {
    return <Navigate to="/" replace />;
  }

  return children;
}
