import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { FeedbackFab } from "@/components/feedback/feedback-fab";
import { AddToHomeScreenHint } from "@/components/pwa/add-to-home-screen-hint";
import { YearInReviewLaunchModal } from "@/components/year-in-review/launch-modal";
import { AppSurface } from "./app-surface";
import { ModeDock } from "./mode-dock";
import { TabBar } from "./tab-bar";
import type { WebUpdate } from "./update-indicator";

type AppShellProps = {
  children: ReactNode;
  /** A new web build, shown as the desktop app's update arrow. */
  webUpdate?: WebUpdate | null;
};

export function AppShell({ children, webUpdate }: AppShellProps) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const hideChrome = pathname.replace(/\/+$/, "") === "/year-in-review";

  return (
    <AppSurface>
      {hideChrome ? null : (
        <>
          <TabBar webUpdate={webUpdate} />
          <YearInReviewLaunchModal />
          <FeedbackFab />
          {/* Above the feedback button and the Mode Dock. */}
          <AddToHomeScreenHint className="bottom-18" />
        </>
      )}
      {/* Mode Dock is position:fixed and floats over content; pages add their own scroll padding. */}
      <div className="flex-1 overflow-hidden">{children}</div>
      {hideChrome ? null : <ModeDock />}
    </AppSurface>
  );
}
