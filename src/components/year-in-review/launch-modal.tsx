import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOptionalTutorial } from "@/components/tutorial/tutorial-context";
import { getActiveReviewYear } from "@/lib/year-in-review/season";
import {
  useAvailableYears,
  useYearInReviewMutations,
  useYearInReviewState,
} from "./use-year-in-review-access";

/**
 * One-time-per-year launch pop-up. Lives in the signed-in app shell (next
 * to `TabBar`), never on the website landing page.
 */
export function YearInReviewLaunchModal() {
  const location = useLocation();
  const navigate = useNavigate();
  const tutorial = useOptionalTutorial();
  const activeYear = getActiveReviewYear(new Date());
  const years = useAvailableYears();
  const state = useYearInReviewState(activeYear);
  const { dismissModal, markOpened } = useYearInReviewMutations();
  const [closed, setClosed] = useState(false);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const onReview = location.pathname.replace(/\/+$/, "") === "/year-in-review";
  const open =
    !closed &&
    activeYear !== null &&
    years !== undefined &&
    years.includes(activeYear) &&
    state !== undefined &&
    !state.modalDismissed &&
    !state.opened &&
    (tutorial?.activeTour ?? null) === null &&
    !onReview;

  const dismiss = () => {
    setClosed(true);
    if (activeYear !== null) void dismissModal({ year: activeYear });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent
        className="gap-0 overflow-hidden p-0 sm:max-w-sm"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          ctaRef.current?.focus();
        }}
      >
        <div className="flex h-28 items-center justify-center bg-primary/10">
          <Sparkles className="size-8 text-primary" aria-hidden />
        </div>
        <div className="px-6 pt-5 text-center">
          <DialogTitle>Your {activeYear} in the Word</DialogTitle>
          <DialogDescription className="mt-2">
            Look back at your notes, highlights and Memory practice from this
            year.
          </DialogDescription>
        </div>
        <div className="flex flex-col gap-2 px-6 pt-5 pb-6">
          <Button
            ref={ctaRef}
            type="button"
            className="w-full"
            autoFocus
            onClick={() => {
              if (activeYear === null) return;
              setClosed(true);
              void markOpened({ year: activeYear });
              void navigate({
                to: "/year-in-review",
                search: { year: activeYear },
              });
            }}
          >
            See my {activeYear}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full text-muted-foreground"
            onClick={dismiss}
          >
            Not now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
