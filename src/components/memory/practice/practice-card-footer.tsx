import type { JSX, RefObject } from "react";
import { ArrowRight, CheckCircle2, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import {
  NEED_A_REFRESHER_LABEL,
  NEED_A_REFRESHER_PASSAGE_TOOLTIP,
  NEED_A_REFRESHER_TOOLTIP,
  TRY_ANOTHER_REFRESHER_LABEL,
} from "@/lib/memory-copy";

import { RefresherOfferButton } from "../memory-refresher-controls";
import { PreviewFillExactAnswerButton } from "../preview-fill-exact-answer-button";
import type { PracticeCardView } from "./practice-card-model";

interface PracticeCardFooterProps {
  view: PracticeCardView;
  isPassage: boolean;
  checked: boolean;
  submitPending: boolean;
  hasHeldTry: boolean;
  versePlainText: string;
  /** The verse text is loading, or failed to load. */
  textUnavailable: boolean;
  mainActionRef: RefObject<HTMLButtonElement | null>;
  refresherOfferRef: RefObject<HTMLButtonElement | null>;
  bannerId: string;
  /** The save error's id, while one is showing. */
  errorId: string | undefined;
  onFillAnswer: (answer: string) => void;
  onCheck: () => void;
  onContinueRead: () => void;
  onContinueResult: () => void;
  /** False for the press that checked the answer. */
  allowResultClick: (event: MouseEvent) => boolean;
  onOpenRefresher: (kind: "after-miss" | "practice") => void;
  onDone: (() => void) | undefined;
  onLeaveDone: () => void;
  leaveDoneLabel: string;
}

/** The buttons for where the card is: read, answer, graded, or done. */
export function PracticeCardFooter({
  view,
  isPassage,
  checked,
  submitPending,
  hasHeldTry,
  versePlainText,
  textUnavailable,
  mainActionRef,
  refresherOfferRef,
  bannerId,
  errorId,
  onFillAnswer,
  onCheck,
  onContinueRead,
  onContinueResult,
  allowResultClick,
  onOpenRefresher,
  onDone,
  onLeaveDone,
  leaveDoneLabel,
}: PracticeCardFooterProps): JSX.Element {
  const resultDescribedBy = [bannerId, errorId].filter(Boolean).join(" ");
  return (
    <CardFooter className="flex justify-end border-t">
      <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
        {view.showDone ? (
          <Button
            ref={mainActionRef}
            type="button"
            variant="default"
            className="flex-1 sm:flex-none"
            onClick={onLeaveDone}
          >
            {leaveDoneLabel}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        ) : checked ? (
          <>
            {view.showHeldOffer ? (
              <RefresherOfferButton
                label={NEED_A_REFRESHER_LABEL}
                onClick={() => onOpenRefresher("after-miss")}
                disabled={submitPending || !hasHeldTry}
                buttonRef={refresherOfferRef}
                describedBy={resultDescribedBy}
                tooltip={
                  isPassage
                    ? NEED_A_REFRESHER_PASSAGE_TOOLTIP
                    : NEED_A_REFRESHER_TOOLTIP
                }
              />
            ) : null}
            {view.showTryAnother ? (
              <RefresherOfferButton
                label={TRY_ANOTHER_REFRESHER_LABEL}
                onClick={() => onOpenRefresher("practice")}
                disabled={submitPending}
              />
            ) : null}
            {onDone ? (
              <Button
                type="button"
                variant="outline"
                className="flex-1 sm:flex-none"
                onClick={onDone}
              >
                Done
              </Button>
            ) : null}
            <Button
              ref={mainActionRef}
              type="button"
              variant="default"
              className="flex-1 sm:flex-none"
              onClick={(event) => {
                if (allowResultClick(event.nativeEvent)) onContinueResult();
              }}
              loading={submitPending}
              aria-describedby={resultDescribedBy}
            >
              {view.resultAction === "saving" ? (
                "Saving…"
              ) : view.resultAction === "try-again" ? (
                <>
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  Try again
                </>
              ) : (
                <>
                  <ArrowRight className="h-4 w-4" aria-hidden />
                  Continue
                </>
              )}
            </Button>
          </>
        ) : view.isReadPrime ? (
          <Button
            ref={mainActionRef}
            type="button"
            variant="default"
            className="flex-1 sm:flex-none"
            onClick={onContinueRead}
            disabled={!view.canContinueRead}
            loading={submitPending}
            aria-describedby={errorId}
          >
            Continue
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Button>
        ) : (
          <>
            <PreviewFillExactAnswerButton
              versePlainText={versePlainText}
              onFill={onFillAnswer}
              disabled={textUnavailable}
            />
            <Button
              type="button"
              variant="default"
              className="flex-1 sm:flex-none"
              onClick={onCheck}
              disabled={!view.canCheckAnswer}
              loading={submitPending}
            >
              {view.gradePending ? (
                "Saving…"
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  Check answer
                </>
              )}
            </Button>
          </>
        )}
      </div>
    </CardFooter>
  );
}
