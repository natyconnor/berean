import { Sparkles } from "lucide-react";
import { Link, useLocation } from "@tanstack/react-router";
import { TooltipButton } from "@/components/ui/tooltip-button";
import { cn } from "@/lib/utils";
import { getActiveReviewYear } from "@/lib/year-in-review/season";
import {
  useAvailableYears,
  useYearInReviewState,
} from "./use-year-in-review-access";

/**
 * Seasonal Sparkles control, left of Settings. Hidden out of season, while
 * years load, and when the active year has nothing to look back on.
 */
export function YearInReviewToolbarButton() {
  const location = useLocation();
  const activeYear = getActiveReviewYear(new Date());
  const years = useAvailableYears();
  const state = useYearInReviewState(activeYear);
  const onReview = location.pathname.replace(/\/+$/, "") === "/year-in-review";
  if (
    activeYear === null ||
    years === undefined ||
    !years.includes(activeYear) ||
    state === undefined
  ) {
    return null;
  }

  const label = `Your ${activeYear} in the Word`;
  const showGlow = !state.opened && !onReview;

  return (
    <TooltipButton
      asChild
      variant="ghost"
      size="icon"
      className={cn(
        "h-8 w-8",
        showGlow && "relative",
        onReview &&
          "h-10 w-10 rounded-none border-b-2 border-b-primary bg-background text-foreground",
      )}
      tooltip={label}
      aria-label={label}
    >
      <Link
        to="/year-in-review"
        search={{ year: activeYear }}
        aria-current={onReview ? "page" : undefined}
      >
        {showGlow ? (
          <span
            aria-hidden
            className="year-in-review-breathe pointer-events-none absolute inset-1 rounded-full bg-primary/25 blur-[3px]"
          />
        ) : null}
        <Sparkles
          className={cn("relative h-4 w-4", showGlow && "text-primary")}
        />
      </Link>
    </TooltipButton>
  );
}
