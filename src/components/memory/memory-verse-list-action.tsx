import { Dumbbell, GraduationCap, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  EXTRA_PRACTICE_TOOLTIP,
  learnActionLabel,
  PRACTICE_MORE_LABEL,
} from "@/lib/memory-copy";
import type { LibraryRowAction } from "@/lib/memory-library-row";
import { cn } from "@/lib/utils";
import { formatVerseRefTitle } from "@/lib/verse-ref-utils";

import type { PracticeVerse } from "./practice/practice-board";

const ROW_BUTTON_CLASS = "shrink-0 max-sm:h-11 max-sm:px-3";

/**
 * A Library row's one quiet session control so a specific verse can be
 * picked without opening its detail: an outline Learn or Review, a ghost
 * Practice on memorized verses, or a ghost Practice more once a learning
 * verse's step for today is done (its status line says when it opens).
 */
export function MemoryVerseListAction({
  action,
  verse,
  onLearn,
  onReview,
  onPractice,
}: {
  /** What `libraryRow` offers for this verse. */
  action: LibraryRowAction;
  verse: PracticeVerse;
  onLearn: (verse: PracticeVerse) => void;
  onReview: (verse: PracticeVerse) => void;
  onPractice: (verse: PracticeVerse) => void;
}) {
  const reference = formatVerseRefTitle(verse.reference);

  if (action === "practice" || action === "practice-more") {
    const label = action === "practice" ? "Practice" : PRACTICE_MORE_LABEL;
    const button = (
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className={cn(ROW_BUTTON_CLASS, "text-muted-foreground")}
        aria-label={`${label} ${reference}`}
        onClick={() => onPractice(verse)}
      >
        <Dumbbell aria-hidden />
        {label}
      </Button>
    );
    if (action === "practice-more") return button;
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent className="max-w-xs">
          {EXTRA_PRACTICE_TOOLTIP}
        </TooltipContent>
      </Tooltip>
    );
  }

  const isReview = action === "review";
  const label = isReview ? "Review" : learnActionLabel(verse);
  const Icon = isReview ? RotateCcw : GraduationCap;
  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      className={ROW_BUTTON_CLASS}
      aria-label={`${label} ${reference}`}
      onClick={() => (isReview ? onReview(verse) : onLearn(verse))}
    >
      <Icon aria-hidden />
      {label}
    </Button>
  );
}
