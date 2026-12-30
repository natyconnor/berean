import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useElementSize } from "@/hooks/use-element-size";
import type { YearInReviewModel } from "@/lib/year-in-review/model";
import { dayLabel } from "@/lib/year-in-review/year-range";

/**
 * What every card can reach: the hover tip, reduced motion, moving through
 * the deck, and a size hook for custom graphics.
 */

export type PointerLike = { clientX: number; clientY: number };

export type ChapterLoad = "loading" | "ready" | "failed" | "retrying";

export type StageApi = {
  tip: (e: PointerLike, content: ReactNode) => void;
  hideTip: () => void;
  reducedMotion: boolean;
  /** Jump back to the first card. */
  restart: () => void;
  /** Go to the next card. */
  next: () => void;
  /** Showing the sample fixture, not the person's data. */
  sample: boolean;
  /** ESV copyright line. EndCard is the only card that draws it. */
  notice?: string;
  /** Load state of a chapter the verse, page, or Recite slides quote. */
  chapterLoad: (book: string, chapter: number) => ChapterLoad;
  /** Re-fetch one chapter. A shared chapter fills every slide that uses it. */
  retryChapter: (book: string, chapter: number) => void;
};

export const StageContext = createContext<StageApi | null>(null);

export function useStage(): StageApi {
  const api = useContext(StageContext);
  if (!api) throw new Error("useStage outside the Year in review stage");
  return api;
}

export type CardProps = { model: YearInReviewModel };

/** A ref with the live size of the element it's put on. */
export function useSize<T extends HTMLElement>(): [
  RefObject<T | null>,
  { w: number; h: number },
] {
  const ref = useRef<T>(null);
  const { width: w, height: h } = useElementSize(ref);
  return [ref, { w, h }];
}

/**
 * True one frame after mount, for CSS transitions that grow from a start
 * state (always true with reduced motion).
 */
export function useEntered(): boolean {
  const { reducedMotion } = useStage();
  const [entered, setEntered] = useState(reducedMotion);
  useEffect(() => {
    if (entered) return;
    let b = 0;
    const a = requestAnimationFrame(() => {
      b = requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      cancelAnimationFrame(a);
      cancelAnimationFrame(b);
    };
  }, [entered]);
  return entered;
}

/** Stop a click inside an interactive graphic from paging the deck. */
export function stop(e: ReactMouseEvent) {
  e.stopPropagation();
}

export const fmt = (n: number) => n.toLocaleString("en-US");

export function plural(n: number, one: string, many = `${one}s`) {
  return `${fmt(n)} ${n === 1 ? one : many}`;
}

/** "Jan 5" for a day-of-year index in the model's year. */
export function dateLabel(model: YearInReviewModel, day: number): string {
  return dayLabel(model.clock.year, day);
}
