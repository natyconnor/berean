import type { JSX } from "react";
import { Dumbbell } from "lucide-react";

import { InternalLink } from "@/components/memory/internal-link";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  EXTRA_PRACTICE_LABEL,
  EXTRA_PRACTICE_TOOLTIP,
} from "@/lib/memory-copy";
import { cn } from "@/lib/utils";

/** "Extra practice", quiet beside a session summary's Done and on Today. */
export function ExtraPracticeLink({
  href,
  variant = "ghost",
  size,
}: {
  href: string;
  variant?: "ghost" | "outline";
  size?: "sm";
}): JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          asChild
          variant={variant}
          size={size}
          className={cn(
            "max-sm:h-11",
            variant === "ghost" && "text-muted-foreground",
          )}
        >
          <InternalLink href={href}>
            <Dumbbell aria-hidden />
            {EXTRA_PRACTICE_LABEL}
          </InternalLink>
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {EXTRA_PRACTICE_TOOLTIP}
      </TooltipContent>
    </Tooltip>
  );
}
