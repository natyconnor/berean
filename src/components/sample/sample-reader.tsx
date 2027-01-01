import { useNavigate } from "@tanstack/react-router";
import { ConvexProvider, useConvex } from "convex/react";
import { ConvexQueryCacheProvider } from "convex-helpers/react/cache";
import { useMemo, useState } from "react";

import { AppSurface } from "@/components/layout/app-surface";
import {
  MemorizeSheetContext,
  type MemorizeSheetApi,
} from "@/components/memory/memorize/memorize-context";
import { PassageView } from "@/components/passage/passage-view";
import {
  TutorialContext,
  type TutorialContextValue,
} from "@/components/tutorial/tutorial-context";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TabContext, type TabContextValue } from "@/lib/tab-context-internal";
import { SAMPLE_CHAPTER } from "../../../shared/sample-chapter";
import { AccountPrompt, type AccountPromptReason } from "./account-prompt";
import { createSampleBackend } from "./sample-backend";
import { SampleBar } from "./sample-bar";
import { readSampleWork, visitorWork } from "./sample-work";

/** The sample has no tours. */
const NO_TOUR: TutorialContextValue = {
  activeTour: null,
  activeStep: null,
  startTour: () => {},
  isTourActive: () => false,
  isStepActive: () => false,
  finishedMainTourBeforeMemorizeStep: false,
};

/**
 * John 1 in the real reader, signed out. Notes, highlights and hearts stay in
 * this browser; another chapter or memorizing asks for an account.
 */
export function SampleReader({
  focusRange,
}: {
  focusRange: { startVerse: number; endVerse: number } | null;
}) {
  const navigate = useNavigate();
  const server = useConvex();
  const backend = useMemo(() => createSampleBackend(server), [server]);
  // Until they write something, open our example so its verse link shows.
  const [exampleRange] = useState(() =>
    visitorWork(readSampleWork()) ? null : { startVerse: 1, endVerse: 1 },
  );
  const [promptReason, setPromptReason] = useState<AccountPromptReason | null>(
    null,
  );

  const tabs = useMemo((): TabContextValue => {
    const goTo: TabContextValue["openTab"] = (passageId, label, search) => {
      if (passageId === SAMPLE_CHAPTER.passageId) {
        // A link to another verse here scrolls to it, as in the app.
        void navigate({
          to: "/sample",
          search: {
            startVerse: search?.startVerse,
            endVerse: search?.endVerse,
          },
        });
        return;
      }
      setPromptReason({ kind: "chapter", label, passageId });
    };
    const { passageId, label } = SAMPLE_CHAPTER;
    return {
      tabs: [{ id: "sample", passageId, label }],
      activeTabId: "sample",
      backPassageId: passageId,
      searchModeActive: false,
      openTab: goTo,
      navigateActiveTab: goTo,
      closeTab: () => {},
      reorderTabs: () => {},
      setActiveTab: () => {},
      setSearchModeActive: () => {},
    };
  }, [navigate]);

  const memorizeSheet = useMemo(
    (): MemorizeSheetApi => ({
      open: () => setPromptReason({ kind: "memorize" }),
      openTarget: null,
    }),
    [],
  );

  return (
    <TooltipProvider>
      <AppSurface>
        <SampleBar />
        {/* Phones scroll sideways to the notes. */}
        <main className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden">
          <ConvexProvider client={backend}>
            <ConvexQueryCacheProvider>
              <TabContext.Provider value={tabs}>
                <MemorizeSheetContext.Provider value={memorizeSheet}>
                  <TutorialContext.Provider value={NO_TOUR}>
                    {/* The reader's columns need 768px. */}
                    <div className="h-full min-w-[768px]">
                      <PassageView
                        book={SAMPLE_CHAPTER.book}
                        chapter={SAMPLE_CHAPTER.chapter}
                        focusRange={focusRange}
                        openNotesInRange={exampleRange}
                      />
                    </div>
                  </TutorialContext.Provider>
                </MemorizeSheetContext.Provider>
              </TabContext.Provider>
            </ConvexQueryCacheProvider>
          </ConvexProvider>
        </main>
      </AppSurface>
      <AccountPrompt
        reason={promptReason}
        onClose={() => setPromptReason(null)}
      />
    </TooltipProvider>
  );
}
