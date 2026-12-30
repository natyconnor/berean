import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { TooltipButton } from "@/components/ui/tooltip-button";
import type { DesktopHistoryState } from "@/lib/desktop-platform";
import { formatCommandOrControlShortcut } from "@/lib/keyboard-shortcuts";

/**
 * Back and Forward for the desktop app, which has no browser toolbar. Renders
 * nothing on the website and on a shell too old to navigate its history.
 */
export function HistoryButtons() {
  const [state, setState] = useState<DesktopHistoryState | null>(null);
  useEffect(() => window.bereanDesktop?.subscribeToHistory?.(setState), []);

  const desktop =
    typeof window === "undefined" ? undefined : window.bereanDesktop;
  const goBack = desktop?.goBack;
  const goForward = desktop?.goForward;
  if (!desktop?.subscribeToHistory || !goBack || !goForward) return null;

  return (
    <div
      role="group"
      aria-label="History"
      className="flex shrink-0 items-center gap-0.5 border-r px-1"
    >
      <TooltipButton
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        tooltip={`Back (${formatCommandOrControlShortcut("[")})`}
        aria-label="Back"
        disabled={!state?.canGoBack}
        onClick={() => goBack()}
      >
        <ChevronLeft className="h-4 w-4" />
      </TooltipButton>
      <TooltipButton
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        tooltip={`Forward (${formatCommandOrControlShortcut("]")})`}
        aria-label="Forward"
        disabled={!state?.canGoForward}
        onClick={() => goForward()}
      >
        <ChevronRight className="h-4 w-4" />
      </TooltipButton>
    </div>
  );
}
