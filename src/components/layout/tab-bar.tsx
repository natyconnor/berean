import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, Reorder } from "framer-motion";
import { useTabs } from "@/lib/use-tabs";
import { TabItem } from "./tab-item";
import { LogOut, Plus, Search, Settings, X } from "lucide-react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { SearchDialog } from "@/components/notes/search-dialog";
import { ThemeDropdown } from "./theme-dropdown";
import { PassageNavigator } from "@/components/bible/passage-navigator";
import { useAuthActions } from "@convex-dev/auth/react";
import { TooltipButton } from "@/components/ui/tooltip-button";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { readSearchWorkspaceState } from "@/lib/search-workspace-state";
import { logInteraction } from "@/lib/dev-log";
import { cn } from "@/lib/utils";
import { formatCommandOrControlShortcut } from "@/lib/keyboard-shortcuts";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import { shouldRevealSearch } from "@/lib/staged-onboarding-thresholds";
import { useOptionalStagedOnboarding } from "@/components/tutorial/staged-onboarding-context";
import { useFeatureHint } from "@/components/tutorial/use-feature-hint";
import { FeatureCallout } from "@/components/tutorial/feature-callout";
import { YearInReviewToolbarButton } from "@/components/year-in-review/toolbar-button";
import { isBereanDesktop } from "@/lib/desktop-platform";
import { UpdateIndicator, type WebUpdate } from "./update-indicator";
import { HistoryButtons } from "./history-buttons";

export function TabBar({ webUpdate = null }: { webUpdate?: WebUpdate | null }) {
  const {
    tabs,
    activeTabId,
    backPassageId,
    setActiveTab,
    closeTab,
    reorderTabs,
  } = useTabs();
  const { signOut } = useAuthActions();
  const location = useLocation();
  const navigate = useNavigate();
  const [passageNavigatorOpen, setPassageNavigatorOpen] = useState(false);
  const [tabsOverflow, setTabsOverflow] = useState(false);
  const tabsViewportRef = useRef<HTMLDivElement>(null);
  const tabsContentRef = useRef<HTMLDivElement>(null);
  const isSearchRoute = location.pathname === "/search";
  const isStudyRoute = location.pathname.startsWith("/study");
  const isSettingsRoute = location.pathname.startsWith("/settings");
  const isYearInReviewRoute =
    location.pathname.replace(/\/+$/, "") === "/year-in-review";
  const savedSearchState = readSearchWorkspaceState();
  const stagedOnboarding = useOptionalStagedOnboarding();
  const milestones = stagedOnboarding?.milestones;
  const searchRevealReached = milestones
    ? shouldRevealSearch(milestones)
    : false;
  const searchHint = useFeatureHint(
    FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY,
    searchRevealReached,
  );
  // Soft-hide rule: only show the search toolbar button once the user has
  // reached the milestone, OR once they've already acknowledged the hint.
  // Memory and Study live in the Mode Dock, not the toolbar.
  const showSearchButton =
    searchRevealReached || searchHint.completed || searchHint.dismissed;
  const searchShortcutLabel = formatCommandOrControlShortcut("K");
  const passageShortcutLabel = formatCommandOrControlShortcut("G");
  const settingsShortcutLabel = formatCommandOrControlShortcut(",");
  const handlePassageNavigatorOpenChange = (nextOpen: boolean) => {
    if (nextOpen !== passageNavigatorOpen) {
      logInteraction(
        "toolbar",
        nextOpen ? "passage-navigator-opened" : "passage-navigator-closed",
      );
    }
    setPassageNavigatorOpen(nextOpen);
  };
  const searchLinkState = {
    q: savedSearchState.params.q,
    tags: savedSearchState.params.tags,
    mode: savedSearchState.params.mode,
    noteId: savedSearchState.params.noteId,
  };

  useLayoutEffect(() => {
    const viewport = tabsViewportRef.current;
    const content = tabsContentRef.current;
    if (!viewport || !content) return;

    const updateOverflow = () => {
      setTabsOverflow(viewport.scrollWidth > viewport.clientWidth + 1);
    };
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(viewport);
    observer.observe(content);
    updateOverflow();

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        // Option+W types "∑" on a Mac, so check the physical key as well.
        if (event.code === "KeyW" || event.key.toLowerCase() === "w") {
          event.preventDefault();
          if (activeTabId) closeTab(activeTabId);
          return;
        }
      }

      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }

      if (event.key.toLowerCase() === "g") {
        event.preventDefault();
        setPassageNavigatorOpen((open) => {
          const nextOpen = !open;
          logInteraction(
            "toolbar",
            nextOpen ? "passage-navigator-opened" : "passage-navigator-closed",
            { trigger: "keyboard" },
          );
          return nextOpen;
        });
        return;
      }

      if (event.key === ",") {
        event.preventDefault();
        if (isSettingsRoute) {
          logInteraction("toolbar", "settings-closed", { trigger: "keyboard" });
          void navigate({
            to: "/passage/$passageId",
            params: { passageId: backPassageId },
          });
        } else {
          logInteraction("toolbar", "settings-opened", { trigger: "keyboard" });
          void navigate({ to: "/settings" });
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [navigate, activeTabId, closeTab, isSettingsRoute, backPassageId]);

  return (
    <div
      className="flex items-center border-b bg-muted/30 h-10 shrink-0"
      data-passage-dismiss-exempt
    >
      <HistoryButtons />
      <ScrollArea
        role="region"
        aria-label="Open passage tabs"
        className="min-w-0 flex-1 overflow-hidden"
        viewportRef={tabsViewportRef}
      >
        <Reorder.Group
          ref={tabsContentRef}
          as="div"
          axis="x"
          values={tabs}
          onReorder={reorderTabs}
          className="flex h-10 w-max min-w-full items-center"
        >
          <AnimatePresence initial={false}>
            {tabs.map((tab) => (
              <TabItem
                key={tab.id}
                tab={tab}
                isActive={
                  !isSearchRoute &&
                  !isStudyRoute &&
                  !isSettingsRoute &&
                  !isYearInReviewRoute &&
                  tab.id === activeTabId
                }
                onActivate={() => setActiveTab(tab.id)}
                onClose={() => closeTab(tab.id)}
              />
            ))}
          </AnimatePresence>
          {!tabsOverflow ? (
            <div className="flex h-10 items-center px-1">
              <PassageNavigator
                open={passageNavigatorOpen}
                onOpenChange={handlePassageNavigatorOpenChange}
                trigger={
                  <TooltipButton
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    tooltip={`Open a new tab to a Bible chapter (${passageShortcutLabel})`}
                    aria-label="Open a new tab to a Bible chapter"
                    data-tour-id="app-book-selector"
                  >
                    <Plus className="h-4 w-4" />
                  </TooltipButton>
                }
              />
            </div>
          ) : null}
        </Reorder.Group>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
      <div
        role="toolbar"
        aria-label="App actions"
        className="mx-1 flex shrink-0 items-center gap-1"
        data-tour-id="app-toolbar"
      >
        {tabsOverflow ? (
          <PassageNavigator
            open={passageNavigatorOpen}
            onOpenChange={handlePassageNavigatorOpenChange}
            trigger={
              <TooltipButton
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                tooltip={`Open a new tab to a Bible chapter (${passageShortcutLabel})`}
                aria-label="Open a new tab to a Bible chapter"
                data-tour-id="app-book-selector"
              >
                <Plus className="h-4 w-4" />
              </TooltipButton>
            }
          />
        ) : null}
        {showSearchButton ? (
          <FeatureCallout
            state={searchHint}
            title="Search your notes"
            description="You have enough notes now that search will come in handy. Open search to find notes by tag or by text."
            primaryActionLabel="Open search"
            onPrimaryAction={() => {
              logInteraction("toolbar", "search-workspace-opened", {
                trigger: "reveal-callout",
              });
              void navigate({ to: "/search", search: searchLinkState });
            }}
            side="bottom"
            align="end"
          >
            <TooltipButton
              asChild
              variant="ghost"
              size="icon"
              className={cn(
                "h-8 w-8",
                isSearchRoute &&
                  "h-10 w-10 rounded-none border-b-2 border-b-primary bg-background text-foreground",
              )}
              tooltip={`Open search workspace (${searchShortcutLabel})`}
              aria-label="Open search workspace"
              data-tour-id="app-search-button"
            >
              <Link
                to="/search"
                search={searchLinkState}
                onClick={() => {
                  logInteraction("toolbar", "search-workspace-opened");
                  // Tapping the revealed button counts as completing the hint,
                  // even if the callout was already shown on an earlier load.
                  if (!searchHint.completed && !searchHint.dismissed) {
                    searchHint.complete();
                  }
                }}
              >
                <Search className="h-4 w-4" />
              </Link>
            </TooltipButton>
          </FeatureCallout>
        ) : null}
        {isBereanDesktop() ? <UpdateIndicator webUpdate={webUpdate} /> : null}
        <YearInReviewToolbarButton />
        <div className="relative">
          {isSettingsRoute ? (
            <TooltipButton
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-none border-b-2 border-b-primary bg-background text-foreground"
              tooltip={`Close settings (${settingsShortcutLabel})`}
              aria-label="Close settings"
              data-tour-id="app-settings-button"
              onClick={() => {
                logInteraction("toolbar", "settings-closed");
                void navigate({
                  to: "/passage/$passageId",
                  params: { passageId: backPassageId },
                });
              }}
            >
              <X className="h-4 w-4" />
            </TooltipButton>
          ) : (
            <TooltipButton
              asChild
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              tooltip={`Open settings (${settingsShortcutLabel})`}
              aria-label="Open settings"
              data-tour-id="app-settings-button"
            >
              <Link
                to="/settings"
                onClick={() => logInteraction("toolbar", "settings-opened")}
              >
                <Settings className="h-4 w-4" />
              </Link>
            </TooltipButton>
          )}
        </div>
        <ThemeDropdown />
        <TooltipButton
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={() => {
            logInteraction("toolbar", "sign-out-started");
            void signOut()
              .then(() => {
                logInteraction("toolbar", "sign-out-completed");
                return navigate({ to: "/" });
              })
              .catch((error) => {
                logInteraction("toolbar", "sign-out-failed", {
                  message:
                    error instanceof Error ? error.message : "unknown-error",
                });
              });
          }}
          tooltip="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </TooltipButton>
      </div>
      <SearchDialog />
    </div>
  );
}
