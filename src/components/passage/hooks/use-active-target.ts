import { useCallback, useRef } from "react";

export type ActiveTarget = ReturnType<typeof useActiveTarget>;

/**
 * The editor the reader is typing in. Closing everything forgets it.
 */
export function useActiveTarget() {
  const activeEditorKeyRef = useRef<string | null>(null);

  const clearActiveEditorFocus = useCallback(() => {
    activeEditorKeyRef.current = null;
  }, []);

  const forgetActiveTarget = useCallback(() => {
    activeEditorKeyRef.current = null;
  }, []);

  return {
    activeEditorKeyRef,
    clearActiveEditorFocus,
    forgetActiveTarget,
  };
}
