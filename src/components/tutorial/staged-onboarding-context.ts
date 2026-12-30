import { createContext, useContext } from "react";

import type { FeatureHintId } from "@/lib/feature-hints";
import type { OnboardingMilestones } from "@/lib/staged-onboarding-thresholds";

export interface FeatureHintRecord {
  hintId: string;
  shownAt?: number;
  completedAt?: number;
  dismissedAt?: number;
}

export interface StagedOnboardingValue {
  milestones: OnboardingMilestones;
  isHintCompleted: (hintId: FeatureHintId) => boolean;
  isHintDismissed: (hintId: FeatureHintId) => boolean;
  isHintShown: (hintId: FeatureHintId) => boolean;
  isHintDisplayActive: (hintId: FeatureHintId) => boolean;
  /** Ask for a turn to show the hint. Pair each call with a release. */
  requestHintDisplay: (hintId: FeatureHintId) => void;
  releaseHintDisplay: (hintId: FeatureHintId) => void;
  markShown: (hintId: FeatureHintId) => void;
  complete: (hintId: FeatureHintId) => void;
  dismiss: (hintId: FeatureHintId) => void;
}

export const StagedOnboardingContext =
  createContext<StagedOnboardingValue | null>(null);

export function useOptionalStagedOnboarding(): StagedOnboardingValue | null {
  return useContext(StagedOnboardingContext);
}
