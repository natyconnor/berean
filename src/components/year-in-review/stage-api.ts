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
import type { CardStatus, YearInReviewModel } from "@/lib/year-in-review/model";
import { dayLabel } from "@/lib/year-in-review/year-range";

/**
 * What every card can reach: the hover tip, the share toast, reduced motion,
 * whether to animate, and a size hook for custom graphics.
 */

export type PointerLike = { clientX: number; clientY: number };

export type StageApi = {
  tip: (e: PointerLike, content: ReactNode) => void;
  hideTip: () => void;
  toast: (message: string) => void;
  reducedMotion: boolean;
  /** Animate on entry. */
  anim: boolean;
  /** The card on stage. */
  card: CardStatus;
  /** Jump back to the first card. */
  restart: () => void;
  /** Go to the next card. */
  next: () => void;
  /** Showing the sample fixture, not the person's data. */
  sample: boolean;
  /** ESV copyright line. EndCard is the only card that draws it. */
  notice?: string;
};

export const StageContext = createContext<StageApi | null>(null);

export function useStage(): StageApi {
  const api = useContext(StageContext);
  if (!api) throw new Error("useStage outside the Year in review stage");
  return api;
}

export type CardProps = { model: YearInReviewModel };

/** Measured size of an element, kept current with a ResizeObserver. */
export function useSize<T extends HTMLElement>(): [
  RefObject<T | null>,
  { w: number; h: number },
] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/**
 * True one frame after mount, for CSS transitions that grow from a start
 * state (always true with reduced motion).
 */
export function useEntered(): boolean {
  const { reducedMotion, anim } = useStage();
  const [entered, setEntered] = useState(reducedMotion || !anim);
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

export const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
