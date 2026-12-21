import { FoldVertical, UnfoldVertical } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SHORTCUT_KBD_CLASS } from "./header-chrome";

interface ExpandAllNotesButtonProps {
  /** Every note group in the chapter is open. */
  isExpanded: boolean;
  onClick: () => void;
  /** Container-query class that visually hides the label in compact chrome. */
  compactLabelClassName: string;
}

const LABEL_LAYER_CLASS = "col-start-1 row-start-1";

/**
 * An action, not a mode: opens or closes every note group in the chapter.
 * Same height as the Focus switch chip, and as wide for both labels, so the
 * header row never shifts.
 */
export function ExpandAllNotesButton({
  isExpanded,
  onClick,
  compactLabelClassName,
}: ExpandAllNotesButtonProps) {
  const Icon = isExpanded ? FoldVertical : UnfoldVertical;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          id="passage-expand-notes"
          onClick={onClick}
          aria-label={isExpanded ? "Collapse all notes" : "Expand all notes"}
          aria-keyshortcuts="E"
          className="inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Icon className="h-3 w-3 shrink-0" aria-hidden />
          <span className={cn("grid", compactLabelClassName)} aria-hidden>
            <span className={cn(LABEL_LAYER_CLASS, isExpanded && "invisible")}>
              Expand all
            </span>
            <span className={cn(LABEL_LAYER_CLASS, !isExpanded && "invisible")}>
              Collapse all
            </span>
          </span>
          <kbd className={SHORTCUT_KBD_CLASS} aria-hidden>
            E
          </kbd>
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {isExpanded
          ? "Close every note in this chapter"
          : "Open every note in this chapter"}
      </TooltipContent>
    </Tooltip>
  );
}
