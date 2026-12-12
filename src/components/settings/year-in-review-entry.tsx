import { Link } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFeatureFlag } from "@/lib/feature-flags";

/** Settings link to the Year in review preview. Hidden unless its flag is on. */
export function YearInReviewEntry() {
  const enabled = useFeatureFlag("yearInReview");
  if (!enabled) return null;
  const year = new Date().getFullYear();
  return (
    <section className="rounded-lg border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">Your {year} in the Word</h2>
        <p className="text-xs text-muted-foreground">
          Look back at this year’s notes, highlights and Memory practice.
          Preview.
        </p>
      </div>
      <Button size="sm" variant="outline" asChild>
        <Link to="/year-in-review" search={{ year }}>
          <Sparkles aria-hidden />
          Open
        </Link>
      </Button>
    </section>
  );
}
