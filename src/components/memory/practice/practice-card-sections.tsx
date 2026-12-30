import type { ComponentProps, JSX } from "react";
import { CheckCircle2 } from "lucide-react";

import { VerseAttemptResult } from "@/components/memory/attempt/verse-attempt-result";
import { Button } from "@/components/ui/button";
import { CardHeader, CardTitle } from "@/components/ui/card";
import type { CompositePassageSegment } from "@/hooks/use-esv-composite-passage";
import { NOW_TRY_WITHOUT_HINTS, stepShortLabel } from "@/lib/memory-copy";
import {
  READER_MEASURE_CLASS,
  READER_REFERENCE_CLASS,
  READER_VERSE_SIZE_CLASS,
  READER_VERSE_TEXT_CLASS,
  SESSION_VERSE_TEXT_CLASS,
} from "@/lib/reader-typography";
import { cn } from "@/lib/utils";
import type { HintToken } from "@/lib/verse-hint";
import { formatVerseRefTitle } from "@/lib/verse-ref-utils";

import type { EsvChapterData } from "../../../../shared/esv-api";
import { verseRefKey } from "../../../../shared/verse-ref-key";
import { EmptyHintPrompt } from "../memory-refresher-controls";
import { HintTokenText } from "../passage/passage-recall-card";
import { LearningJourneyBar } from "./learning-journey-bar";
import type { PracticeCardView } from "./practice-card-model";
import type { PracticeChrome } from "./practice-stages";

/** The step, the verse, what to do, and how far along it is. */
export function PracticeCardHeader({
  headerId,
  stepLabel,
  title,
  position,
  stageColor,
  view,
  locked,
  learnStage,
  journeyBar,
}: {
  headerId: string;
  stepLabel: string;
  title: string;
  /** "Verse 2 of 5", or how much a passage card recites. */
  position: string;
  stageColor: PracticeChrome;
  view: PracticeCardView;
  locked: boolean;
  learnStage: number;
  journeyBar: ComponentProps<typeof LearningJourneyBar>;
}): JSX.Element {
  return (
    <CardHeader className="gap-3 text-center">
      <div>
        <p
          id={headerId}
          className={cn(
            "inline-flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-[0.12em]",
            stageColor.text,
          )}
        >
          <span
            className={cn("h-2 w-2 rounded-full", stageColor.dot)}
            aria-hidden
          />
          {stepLabel}
        </p>
        <CardTitle className={cn("mt-2", READER_REFERENCE_CLASS)}>
          {title}
        </CardTitle>
      </div>
      <p className="text-sm text-muted-foreground">{position}</p>
      <p className={cn("text-xs font-medium", stageColor.text)}>
        {view.promptLine}
      </p>
      {view.sessionGoalLabel && !locked && !view.showReviewed ? (
        <p className="text-xs tabular-nums text-muted-foreground">
          {view.sessionGoalLabel}
        </p>
      ) : null}
      {view.showJourneyBar ? <LearningJourneyBar {...journeyBar} /> : null}
      {locked ? (
        <p className="text-xs text-muted-foreground">
          Tomorrow: {stepShortLabel(learnStage)}
        </p>
      ) : null}
    </CardHeader>
  );
}

/** In place of the verse once today's step or review is done. */
export function PracticeCardDone({
  title,
  line,
  stageColor,
}: {
  title: string;
  line: string | undefined;
  stageColor: PracticeChrome;
}): JSX.Element {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-xl border bg-background/75 px-5 py-8 text-center">
      <CheckCircle2 className={cn("h-8 w-8", stageColor.text)} aria-hidden />
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{line}</p>
    </div>
  );
}

/** The verse as hinted for this step, or the prompt to type it unaided. */
export function PracticeCardHint({
  isPassage,
  stageColor,
  loading,
  error,
  onRetryLoad,
  hidden,
  tokens,
  step2PromptId,
  onRefresher,
  refreshFirst,
  disabled,
}: {
  isPassage: boolean;
  stageColor: PracticeChrome;
  loading: boolean;
  error: string | null;
  onRetryLoad: () => void;
  /** From memory: no words shown. */
  hidden: boolean;
  tokens: HintToken[];
  /** Set on the refresher's From memory step, whose prompt has this id. */
  step2PromptId: string | undefined;
  onRefresher: (() => void) | undefined;
  refreshFirst: boolean;
  disabled: boolean;
}): JSX.Element {
  return (
    <div
      className={cn(
        "mx-auto min-h-[220px] rounded-xl border bg-background/75 px-5 py-5 text-left",
        SESSION_VERSE_TEXT_CLASS,
        READER_MEASURE_CLASS,
        // A whole passage scrolls inside the card instead of
        // pushing the answer box off the screen.
        isPassage && "max-h-[45vh] overflow-y-auto",
        stageColor.panel,
      )}
    >
      {loading ? (
        <div className="space-y-3 py-2">
          <div className="h-4 w-full animate-pulse rounded bg-muted" />
          <div className="h-4 w-11/12 animate-pulse rounded bg-muted" />
          <div className="h-4 w-10/12 animate-pulse rounded bg-muted" />
        </div>
      ) : error ? (
        <div className="space-y-3 font-sans">
          <p className="text-sm text-destructive">
            Couldn&apos;t load verse text.
          </p>
          <Button size="sm" variant="outline" onClick={onRetryLoad}>
            Retry
          </Button>
        </div>
      ) : hidden ? (
        <EmptyHintPrompt
          passage={isPassage}
          message={step2PromptId ? NOW_TRY_WITHOUT_HINTS : undefined}
          messageId={step2PromptId}
          onRefresher={onRefresher}
          refreshFirst={refreshFirst}
          disabled={disabled}
        />
      ) : (
        <HintTokenText tokens={tokens} />
      )}
    </div>
  );
}

/** The graded try, with the full text below it unless it was exact. */
export function PracticeCardResult({
  result,
  showFullText,
  segments,
  verses,
}: {
  result: ComponentProps<typeof VerseAttemptResult>;
  showFullText: boolean;
  /** A passage card's text, verse by verse. */
  segments: readonly CompositePassageSegment[] | undefined;
  /** A verse card's text. */
  verses: EsvChapterData["verses"] | undefined;
}): JSX.Element {
  const lines = segments
    ? segments.map((segment) => ({
        key: verseRefKey(segment.reference),
        label: formatVerseRefTitle(segment.reference),
        text: segment.text,
      }))
    : verses?.map((verse) => ({
        key: String(verse.number),
        label: String(verse.number),
        text: verse.text,
      }));
  return (
    <div className="space-y-4">
      <VerseAttemptResult {...result} />
      {showFullText && (
        <div
          className={cn(
            "mx-auto rounded-xl border bg-card/60 px-4 py-3 text-left",
            READER_VERSE_SIZE_CLASS,
            READER_MEASURE_CLASS,
            segments && "max-h-[45vh] overflow-y-auto",
          )}
        >
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Full text
          </p>
          {lines?.map(({ key, label, text }) => (
            <p key={key} className={READER_VERSE_TEXT_CLASS}>
              <span className="mr-1 align-top font-sans text-xs font-semibold text-muted-foreground">
                {label}
              </span>
              {text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
