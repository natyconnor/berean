import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { FeedbackFab } from "@/components/feedback/feedback-fab";
import { AddToHomeScreenHint } from "@/components/pwa/add-to-home-screen-hint";
import { GRAIN_CONFIG } from "@/lib/candlelight-grain";
import { YearInReviewLaunchModal } from "@/components/year-in-review/launch-modal";
import { ModeDock } from "./mode-dock";
import { TabBar } from "./tab-bar";
import type { WebUpdate } from "./update-indicator";

type AppShellProps = {
  children: ReactNode;
  /** A new web build, shown as the desktop app's update arrow. */
  webUpdate?: WebUpdate | null;
};

function AppShellSurface({ children, webUpdate }: AppShellProps) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const hideChrome = pathname.replace(/\/+$/, "") === "/year-in-review";

  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const shell = shellRef.current;
    if (!GRAIN_CONFIG.grainLightFalloff || !shell) return;

    const root = document.documentElement;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        shell.style.setProperty(
          "--cl-light-x",
          `${(e.clientX / window.innerWidth) * 100}%`,
        );
        shell.style.setProperty(
          "--cl-light-y",
          `${(e.clientY / window.innerHeight) * 100}%`,
        );
      });
    };

    const onLeave = () => {
      cancelAnimationFrame(rafId);
      shell.style.removeProperty("--cl-light-x");
      shell.style.removeProperty("--cl-light-y");
    };

    document.addEventListener("mousemove", onMove);
    root.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("mousemove", onMove);
      root.removeEventListener("mouseleave", onLeave);
      shell.style.removeProperty("--cl-light-x");
      shell.style.removeProperty("--cl-light-y");
    };
  }, []);

  return (
    <div
      ref={shellRef}
      data-feedback-capture-root
      className="flex flex-col h-screen w-screen overflow-hidden bg-background cl-theme cl-grain-full cl-grain-lightfalloff"
      style={
        {
          "--cl-grain-intensity": GRAIN_CONFIG.grainIntensity,
        } as React.CSSProperties
      }
    >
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
    </div>
  );
}

export function AppShell({ children, webUpdate }: AppShellProps) {
  return <AppShellSurface webUpdate={webUpdate}>{children}</AppShellSurface>;
}
