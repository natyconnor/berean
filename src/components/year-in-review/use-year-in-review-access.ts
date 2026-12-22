import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { api } from "../../../convex/_generated/api";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import { getMaxEligibleSettingsYear } from "@/lib/year-in-review/season";

/** Eligible recap years, newest first. `undefined` while the query loads. */
export function useAvailableYears(): number[] | undefined {
  const maxYear = getMaxEligibleSettingsYear(new Date());
  const timeZone = getViewerTimeZone() ?? "UTC";
  return useQuery(api.yearInReview.availableYears, { timeZone, maxYear });
}

/** Launch/open state for one year. Skipped when `year` is null. */
export function useYearInReviewState(
  year: number | null,
): { modalDismissed: boolean; opened: boolean } | undefined {
  return useQuery(
    api.yearInReview.getYearState,
    year !== null ? { year } : "skip",
  );
}

export function useYearInReviewMutations() {
  const dismissModal = useMutation(api.yearInReview.dismissModal);
  const markOpened = useMutation(api.yearInReview.markOpened);
  return { dismissModal, markOpened };
}
