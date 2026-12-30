import { useCallback, useRef, useState } from "react";

import { areFocusTargetsEqual } from "./focus-target";
import type { FocusTarget } from "./passage-note-editors";

export type ActiveTarget = ReturnType<typeof useActiveTarget>;

/**
 * The verse or passage the reader last touched, and the editor they are typing
 * in. Focus mode keeps these when it turns on (`targetToFocus`).
 */
export function useActiveTarget() {
  const [currentFocusTarget, setCurrentFocusTarget] =
    useState<FocusTarget | null>(null);
  const activeEditorKeyRef = useRef<string | null>(null);
  const lastActiveTargetRef = useRef<FocusTarget | null>(null);

  const markTargetActive = useCallback((target: FocusTarget) => {
    lastActiveTargetRef.current = target;
    setCurrentFocusTarget((prev) =>
      areFocusTargetsEqual(prev, target) ? prev : target,
    );
  }, []);

  const clearActiveEditorFocus = useCallback(() => {
    activeEditorKeyRef.current = null;
  }, []);

  const forgetActiveTarget = useCallback(() => {
    activeEditorKeyRef.current = null;
    lastActiveTargetRef.current = null;
    setCurrentFocusTarget(null);
  }, []);

  return {
    currentFocusTarget,
    activeEditorKeyRef,
    lastActiveTargetRef,
    markTargetActive,
    clearActiveEditorFocus,
    forgetActiveTarget,
  };
}
