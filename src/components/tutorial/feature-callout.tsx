import type { ReactNode } from "react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useMarkHintShownWhenPending,
  type FeatureHintState,
} from "./use-feature-hint";

interface FeatureCalloutProps {
  state: FeatureHintState;
  title: ReactNode;
  description: ReactNode;
  /**
   * Element the callout anchors to. The callout opens whenever
   * `state.pending` is true. Use a wrapping element (e.g. the toolbar button
   * the callout points at) so the popover can position correctly.
   */
  children: ReactNode;
  primaryActionLabel: string;
  /** Runs before the hint is marked complete, such as to navigate. */
  onPrimaryAction?: () => void;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
}

export function FeatureCallout({
  state,
  title,
  description,
  children,
  primaryActionLabel,
  onPrimaryAction,
  side = "bottom",
  align = "center",
}: FeatureCalloutProps) {
  const open = state.pending;
  useMarkHintShownWhenPending(state);

  const handlePrimary = () => {
    onPrimaryAction?.();
    state.complete();
  };

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <span
          className={cn(
            "relative inline-flex",
            open && "rounded-md ring-2 ring-primary/60",
          )}
        >
          {children}
        </span>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={10}
        className="w-72 space-y-3 border-primary/30 bg-popover/95 backdrop-blur"
      >
        <PopoverHeader>
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            New
          </span>
          <PopoverTitle>{title}</PopoverTitle>
          <PopoverDescription>{description}</PopoverDescription>
        </PopoverHeader>
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => state.dismiss()}>
            Got it
          </Button>
          <Button size="sm" onClick={handlePrimary}>
            {primaryActionLabel}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
