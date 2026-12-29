import { v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";

/** The synced settings the client reads: finished tours and tag colors. */
export const tutorialStatusValue = v.object({
  mainTutorialCompletedAt: v.optional(v.number()),
  advancedSearchTutorialCompletedAt: v.optional(v.number()),
  focusModeTutorialCompletedAt: v.optional(v.number()),
  categoryColors: v.record(v.string(), v.string()),
});

export type TutorialStatus = Infer<typeof tutorialStatusValue>;

export function resolveTutorialStatus(
  settings: Doc<"userSettings"> | null,
): TutorialStatus {
  return {
    mainTutorialCompletedAt: settings?.mainOnboardingCompletedAt,
    advancedSearchTutorialCompletedAt:
      settings?.advancedSearchOnboardingCompletedAt,
    focusModeTutorialCompletedAt: settings?.focusModeOnboardingCompletedAt,
    categoryColors: settings?.starterTagCategoryColors ?? {},
  };
}
