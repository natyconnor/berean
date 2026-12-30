import { useCallback, useEffect, useRef } from "react";

import {
  isInsideDismissExemptChrome,
  isInsideInteractiveSurface,
} from "./passage-outside-click";

/**
 * Calls `onOutsideClick` for a click that is on no note, verse or toolbar and
 * selects no text. Returns a function that skips the next click, for the one
 * the browser sends when a drag across verses ends.
 */
export function useOutsideClick(onOutsideClick: () => void): () => void {
  const skipNextClickRef = useRef(false);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (skipNextClickRef.current) {
        skipNextClickRef.current = false;
        return;
      }

      const textSelection = window.getSelection();
      if (textSelection && !textSelection.isCollapsed) {
        return;
      }

      if (isInsideInteractiveSurface(event)) return;
      if (isInsideDismissExemptChrome(event)) return;

      onOutsideClick();
    }

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [onOutsideClick]);

  return useCallback(() => {
    skipNextClickRef.current = true;
  }, []);
}
