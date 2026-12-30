import { useEffect, useRef, useState } from "react";

interface UsePassageScrollRestorationOptions {
  book: string;
  chapter: number;
  focusStartVerse?: number;
  focusRequestKey: string | null;
  focusLayoutKey: string | null;
  hasData: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
  viewportRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Where each chapter was left, until the page reloads. Outside the hook because
 * the reader remounts for every chapter.
 */
const savedScrollPositions = new Map<string, number>();

export function usePassageScrollRestoration({
  book,
  chapter,
  focusStartVerse,
  focusRequestKey,
  focusLayoutKey,
  hasData,
  containerRef,
  viewportRef,
}: UsePassageScrollRestorationOptions) {
  const [isScrolled, setIsScrolled] = useState(false);
  const handledFocusRequestRef = useRef<string | null>(null);

  useEffect(() => {
    if (!focusLayoutKey || typeof focusStartVerse !== "number") {
      handledFocusRequestRef.current = null;
      return;
    }
    if (!hasData) return;
    if (handledFocusRequestRef.current === focusLayoutKey) return;

    let attempts = 0;
    const maxAttempts = 30;

    const scrollToTarget = () => {
      const viewport = viewportRef.current;
      const selector = `[data-verse-number="${focusStartVerse}"]`;
      const target =
        containerRef.current?.querySelector<HTMLElement>(selector) ??
        document.querySelector<HTMLElement>(selector);

      if (!target || !viewport) return false;

      const viewportRect = viewport.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const nextScrollTop = Math.max(
        targetRect.top -
          viewportRect.top +
          viewport.scrollTop -
          viewport.clientHeight / 2 +
          targetRect.height / 2,
        0,
      );

      viewport.scrollTo({ top: nextScrollTop, behavior: "smooth" });
      handledFocusRequestRef.current = focusLayoutKey;
      return true;
    };

    if (scrollToTarget()) return;

    const intervalId = window.setInterval(() => {
      attempts += 1;
      if (scrollToTarget() || attempts >= maxAttempts) {
        window.clearInterval(intervalId);
      }
    }, 100);

    return () => window.clearInterval(intervalId);
  }, [containerRef, focusLayoutKey, focusStartVerse, hasData, viewportRef]);

  // The viewport only exists once the chapter has loaded, so both effects wait
  // for `hasData`.
  const chapterKey = `${book}-${chapter}`;
  useEffect(() => {
    if (focusRequestKey || !hasData) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const saved = savedScrollPositions.get(chapterKey) ?? 0;
    viewport.scrollTop = saved;
    queueMicrotask(() => {
      setIsScrolled(saved > 0);
    });
  }, [chapterKey, focusRequestKey, hasData, viewportRef]);

  useEffect(() => {
    if (!hasData) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    const onScroll = () => {
      savedScrollPositions.set(chapterKey, viewport.scrollTop);
      setIsScrolled(viewport.scrollTop > 0);
    };
    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", onScroll);
  }, [chapterKey, hasData, viewportRef]);

  return { isScrolled };
}
