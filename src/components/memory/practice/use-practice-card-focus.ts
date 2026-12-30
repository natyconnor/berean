import { type RefObject, useEffect, useId, useRef } from "react";

import { useEnterToClick } from "@/hooks/use-enter-to-click";
import { useFreshPressActivation } from "@/hooks/use-fresh-press-activation";
import { revealStepHeader } from "./reveal-step-header";

/** The controls a practice card moves focus between, and how it does. */
export function usePracticeCardFocus() {
  const answerInputRef = useRef<HTMLTextAreaElement>(null);
  /** The one main button: Read's Continue, or the result's action. */
  const mainActionRef = useRef<HTMLButtonElement>(null);
  const refresherOfferRef = useRef<HTMLButtonElement>(null);
  /** A refresher step opened (or reached by Continue), label not yet revealed. */
  const revealPendingRef = useRef(false);
  const idPrefix = useId();
  const headerId = `${idPrefix}-refresher-header`;

  function focusAnswer() {
    revealPendingRef.current = false;
    window.requestAnimationFrame(() => answerInputRef.current?.focus());
  }

  /**
   * Once the new refresher step has rendered, bring its label into view. The
   * answer box is focused without scrolling, so it cannot push the label off
   * the top first.
   */
  function revealStep() {
    revealPendingRef.current = true;
    window.requestAnimationFrame(() => {
      revealPendingRef.current = false;
      answerInputRef.current?.focus({ preventScroll: true });
      revealStepHeader(headerId);
    });
  }

  return {
    answerInputRef,
    mainActionRef,
    refresherOfferRef,
    revealPendingRef,
    headerId,
    bannerId: `${idPrefix}-result-banner`,
    errorId: `${idPrefix}-save-error`,
    step2PromptId: `${idPrefix}-step2-prompt`,
    focusAnswer,
    revealStep,
  };
}

/**
 * Focuses the control the learner needs next as the card changes, and lets
 * Enter press it. Returns the guard for the result's button, so the press that
 * checked the answer can't also dismiss the result.
 */
export function useFocusNextControl({
  answerInputRef,
  mainActionRef,
  refresherOfferRef,
  revealPendingRef,
  bannerId,
  checked,
  isReadPrime,
  showDone,
  offeringRefresher,
  hasHeldTry,
  submitPending,
  saveError,
}: {
  answerInputRef: RefObject<HTMLTextAreaElement | null>;
  mainActionRef: RefObject<HTMLButtonElement | null>;
  refresherOfferRef: RefObject<HTMLButtonElement | null>;
  revealPendingRef: RefObject<boolean>;
  bannerId: string;
  checked: boolean;
  isReadPrime: boolean;
  showDone: boolean;
  /** A held miss is on screen, so "Need a refresher?" comes first. */
  offeringRefresher: boolean;
  hasHeldTry: boolean;
  submitPending: boolean;
  saveError: string | null;
}) {
  const resultPress = useFreshPressActivation(checked);
  // Read Continue and the result-view Continue / Try again share one control
  // (only one is mounted at a time) so Enter can advance both steps.
  useEnterToClick(
    offeringRefresher && !saveError ? refresherOfferRef : mainActionRef,
    showDone || checked || isReadPrime,
    checked ? { swallowKey: resultPress.shouldSwallowKey } : undefined,
  );

  useEffect(() => {
    if (showDone || (!checked && !isReadPrime)) return;
    if (submitPending) return;
    const refresherFirst = offeringRefresher && !saveError;
    if (refresherFirst && !hasHeldTry) return;
    const target = refresherFirst
      ? refresherOfferRef.current
      : mainActionRef.current;
    target?.focus({ preventScroll: true });
    document.getElementById(bannerId)?.scrollIntoView?.({ block: "nearest" });
  }, [
    checked,
    isReadPrime,
    showDone,
    submitPending,
    saveError,
    offeringRefresher,
    hasHeldTry,
    bannerId,
    mainActionRef,
    refresherOfferRef,
  ]);

  // After Read advances into a typing band (or when landing mid-ladder), put
  // the caret in the answer box. Continue is unmounted, so without this the
  // document is left unfocused until the learner clicks.
  // When a refresher opens or Continue reaches its next step, focus must not
  // scroll until the label is revealed: bringing the answer box in first
  // would push a visible label off the top and force the reveal to scroll.
  useEffect(() => {
    if (showDone || checked || isReadPrime) return;
    answerInputRef.current?.focus({ preventScroll: revealPendingRef.current });
  }, [answerInputRef, checked, isReadPrime, revealPendingRef, showDone]);

  return resultPress;
}
