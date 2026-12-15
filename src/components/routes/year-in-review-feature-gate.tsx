import type { ReactNode } from "react";
import { Navigate } from "@tanstack/react-router";

import { useFeatureFlag } from "@/lib/feature-flags";

export function YearInReviewFeatureGate({ children }: { children: ReactNode }) {
  const enabled = useFeatureFlag("yearInReview");
  if (!enabled) {
    return <Navigate to="/" replace />;
  }

  return children;
}
