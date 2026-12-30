import { Link } from "@tanstack/react-router";
import { ChevronRight, Sparkles } from "lucide-react";
import { useAvailableYears } from "@/components/year-in-review/use-year-in-review-access";
import { cn } from "@/lib/utils";

/**
 * Year-round Settings list of eligible recaps. Hidden while years load and
 * when none have activity.
 */
export function YearInReviewEntry() {
  const years = useAvailableYears();
  if (years === undefined || years.length === 0) return null;
  return (
    <section className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <Sparkles className="size-4 text-primary" aria-hidden />
        <h2 className="text-sm font-semibold">Year in Review</h2>
      </div>
      {years.map((year, index) => (
        <Link
          key={year}
          to="/year-in-review"
          search={{ year }}
          aria-label={`Your ${year} in the Word`}
          className={cn(
            "flex items-center justify-between border-t px-4 py-3 text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            index === years.length - 1 && "rounded-b-lg",
          )}
        >
          <span className="font-medium">{year}</span>
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        </Link>
      ))}
    </section>
  );
}
