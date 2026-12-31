import { Share, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  getStorage,
  readStorageItem,
  writeStorageItem,
} from "@/lib/browser-storage";
import { logInteraction } from "@/lib/dev-log";
import { isBereanDesktop, isPwaStandalone } from "@/lib/desktop-platform";
import {
  ADD_TO_HOME_SCREEN_DISMISSED_KEY,
  shouldShowAddToHomeScreenHint,
} from "@/lib/pwa-install-hint";
import { cn } from "@/lib/utils";

function readDismissed(): boolean {
  // With storage blocked a dismissal can't be kept: do not nag on every visit.
  if (getStorage("local") === null) return true;
  return readStorageItem("local", ADD_TO_HOME_SCREEN_DISMISSED_KEY) !== null;
}

function shouldShowNow(): boolean {
  if (typeof window === "undefined") return false;
  return shouldShowAddToHomeScreenHint({
    userAgent: window.navigator.userAgent,
    maxTouchPoints: window.navigator.maxTouchPoints ?? 0,
    isStandalone: isPwaStandalone(),
    isDesktop: isBereanDesktop(),
    isDismissed: readDismissed(),
  });
}

/**
 * A small, dismissible suggestion to install Berean from Safari's share
 * sheet. iPad Safari only (see `shouldShowAddToHomeScreenHint`); never in the
 * desktop app or once installed. Dismissing it hides it for good.
 *
 * `className` says how far up from the bottom left it sits, to clear what the
 * page keeps down there.
 */
export function AddToHomeScreenHint({ className }: { className: string }) {
  const [isVisible, setIsVisible] = useState(shouldShowNow);

  if (!isVisible) return null;

  const dismiss = () => {
    writeStorageItem("local", ADD_TO_HOME_SCREEN_DISMISSED_KEY, "1");
    logInteraction("pwa", "add-to-home-screen-hint-dismissed", {});
    setIsVisible(false);
  };

  return (
    <div
      aria-live="polite"
      className={cn(
        "fixed left-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] items-start gap-3 rounded-xl border border-border/70 bg-background/95 p-4 text-left text-foreground shadow-2xl backdrop-blur",
        className,
      )}
      role="status"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold tracking-tight">
          Add Berean to your Home Screen
        </p>
        <p className="text-sm text-muted-foreground">
          Tap{" "}
          <Share
            aria-label="Share"
            className="inline size-4 -translate-y-px align-middle"
          />{" "}
          in Safari, then choose <strong>Add to Home Screen</strong> to open
          Berean like an app.
        </p>
      </div>
      <Button
        aria-label="Dismiss"
        className="-mt-1 -mr-1"
        onClick={dismiss}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        <X />
      </Button>
    </div>
  );
}
