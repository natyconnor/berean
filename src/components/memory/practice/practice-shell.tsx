import type { JSX, ReactNode, Ref } from "react";

import { SessionBackButton } from "@/components/memory/session-back-button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { MemorySessionLabel } from "@/lib/memory-session";
import type { SessionProgress } from "@/lib/session-progress";
import { SessionHeaderProgress } from "./session-header-progress";

/** The page around a session: Back, its name and progress, and a scroll area. */
export function PracticeShell({
  sessionLabel,
  scopeLabel,
  onExit,
  onHome,
  backLabel = "Back to Memory",
  exitHref,
  backDisabled = false,
  progress,
  viewportRef,
  children,
}: {
  sessionLabel: MemorySessionLabel;
  scopeLabel: string;
  onExit: () => void;
  onHome?: () => void;
  backLabel?: string;
  exitHref?: string;
  backDisabled?: boolean;
  progress?: SessionProgress;
  viewportRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <header className="shrink-0 border-b px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <SessionBackButton
            onExit={onExit}
            onHome={onHome}
            label={backLabel}
            exitHref={exitHref}
            disabled={backDisabled}
          />
          <h1 className="flex min-w-0 items-baseline gap-2 text-lg tracking-tight">
            <span className="shrink-0 font-semibold">{sessionLabel}</span>
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
            <span className="truncate font-medium text-muted-foreground">
              {scopeLabel}
            </span>
          </h1>
          {progress ? <SessionHeaderProgress progress={progress} /> : null}
        </div>
      </header>
      <ScrollArea className="min-h-0 flex-1" viewportRef={viewportRef}>
        <div className="mx-auto max-w-6xl px-5 pt-6 pb-24">{children}</div>
      </ScrollArea>
    </div>
  );
}
