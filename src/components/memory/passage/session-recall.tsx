import type { JSX } from "react";

import {
  PassageRecallCard,
  type PassageRecallResult,
  type PassageRecallResultView,
} from "@/components/memory/passage/passage-recall-card";
import type { PassageRecall } from "@/components/memory/passage/passage-recalls";
import type { PassageRefresher } from "@/components/memory/passage/passage-refresher";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { refresherHeader } from "@/lib/memory-copy";

/**
 * A session's recall on its card. Keyed by what is recited and the refresher's
 * phase, so each refresher step mounts fresh and focuses an empty answer box:
 * step 1 when the refresher opens, the rest on Continue.
 */
export function SessionRecall({
  recall,
  view,
  phaseLabel,
  refresher,
  onRefresher,
  stale,
  resultView,
  onSubmit,
  onContinueAfterResult,
}: {
  recall: PassageRecall;
  view: PassageView;
  /** The card's step, which an open refresher replaces with its own. */
  phaseLabel: string;
  refresher: PassageRefresher;
  /** Opens the refresher from an untried card, where it is offered. */
  onRefresher?: () => void;
  stale?: boolean;
  resultView: PassageRecallResultView | null;
  onSubmit: (result: PassageRecallResult) => Promise<boolean>;
  onContinueAfterResult: () => Promise<boolean>;
}): JSX.Element {
  return (
    <PassageRecallCard
      key={`${recall.mode}:${recall.title}:${refresher.phase}`}
      mode={recall.mode}
      phaseLabel={
        refresher.step
          ? refresherHeader(refresher.step, refresher.total)
          : phaseLabel
      }
      title={recall.title}
      subtitle={recall.subtitle}
      promptLine={recall.promptLine}
      versePlainText={recall.versePlainText}
      loading={recall.loading}
      error={recall.error}
      retry={recall.retry}
      hint={recall.hint}
      pickUpCue={recall.pickUpCue}
      stopBeforeCue={recall.stopBeforeCue}
      learnStage={recall.learnStage}
      stageReps={recall.stageReps}
      status={recall.status}
      showJourneyBar={recall.showJourneyBar}
      intervalDays={view.intervalDays}
      ease={view.ease}
      readContinue={recall.readContinue}
      onRefresher={onRefresher}
      stale={stale}
      resultView={resultView}
      onSubmit={onSubmit}
      onContinueAfterResult={onContinueAfterResult}
      revealHeader={refresher.isOpen}
    />
  );
}
