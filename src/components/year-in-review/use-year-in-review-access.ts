import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache";
import { api } from "../../../convex/_generated/api";
import { getMaxEligibleSettingsYear } from "@/lib/year-in-review/season";

/**
 * Eligible recap years, newest first. `undefined` while the query loads, and
 * empty until the server has built this user's list.
 */
export function useAvailableYears(): number[] | undefined {
  const maxYear = getMaxEligibleSettingsYear(new Date());
  return useQuery(api.yearInReview.availableYears, { maxYear });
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
