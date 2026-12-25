import { useCallback, useEffect, useRef, type RefObject } from "react";

/** Covers the open/close animations, which change heights as they run. */
const HOLD_MS = 450;

/** Room above the verse for the bar on an open passage's top edge. */
const EDGE_GAP = 32;

/** The reader took over scrolling, so stop holding the verse. */
const USER_SCROLL_EVENTS = [
  "wheel",
  "touchstart",
  "pointerdown",
  "keydown",
] as const;

/**
 * Wraps `change` so the verse it is called with stays at its place on screen,
 * or comes into view if it was off screen.
 * Switching from one open passage to another closes the first, which would
 * otherwise move the verses the reader is going to.
 */
export function useKeepVerseInPlace(
  containerRef: RefObject<HTMLElement | null>,
  viewportRef: RefObject<HTMLElement | null>,
  change: (verseNumber: number) => void,
): (verseNumber: number) => void {
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const hold = useCallback(
    (verseNumber: number) => {
      stopRef.current?.();
      const viewport = viewportRef.current;
      const verseElements = () =>
        Array.from(
          containerRef.current?.querySelectorAll(
            `[data-verse-number="${verseNumber}"]`,
          ) ?? [],
        );
      const [before] = verseElements();
      if (!viewport || !before) return;

      // A long passage's pill can go to a verse that is off screen. Bring that
      // one into the upper half, so the passage it opens can be seen.
      const view = viewport.getBoundingClientRect();
      const top = Math.min(
        Math.max(before.getBoundingClientRect().top, view.top + EDGE_GAP),
        view.top + view.height / 2,
      );
      const until = performance.now() + HOLD_MS;
      let frame = 0;
      const stop = () => {
        cancelAnimationFrame(frame);
        for (const type of USER_SCROLL_EVENTS) {
          window.removeEventListener(type, stop, true);
        }
        stopRef.current = null;
      };
      const step = () => {
        // The old element stays in the page while it fades out.
        const after = verseElements().find((element) => element !== before);
        if (after) {
          viewport.scrollTop += after.getBoundingClientRect().top - top;
        }
        if (performance.now() < until) frame = requestAnimationFrame(step);
        else stop();
      };
      frame = requestAnimationFrame(step);
      for (const type of USER_SCROLL_EVENTS) {
        window.addEventListener(type, stop, true);
      }
      stopRef.current = stop;
    },
    [containerRef, viewportRef],
  );

  return useCallback(
    (verseNumber: number) => {
      hold(verseNumber);
      change(verseNumber);
    },
    [change, hold],
  );
}
