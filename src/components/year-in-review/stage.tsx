import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { useStage, type PointerLike } from "./stage-api";

/** Card building blocks: hover tip, count-up, layouts. */

export type TipHandle = {
  show: (e: PointerLike, content: ReactNode) => void;
  hide: () => void;
};

/** The hover tip, positioned inside the frame and kept off its edges. */
export function Tip({
  frameRef,
  ref,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  ref: Ref<TipHandle>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const [content, setContent] = useState<ReactNode>(null);
  const [on, setOn] = useState(false);
  const pending = useRef<PointerLike | null>(null);
  const place = () => {
    const frame = frameRef.current;
    const tip = el.current;
    const p = pending.current;
    if (!frame || !tip || !p) return;
    const r = frame.getBoundingClientRect();
    let x = p.clientX - r.left + 16;
    let y = p.clientY - r.top + 16;
    const tw = tip.offsetWidth;
    const th = tip.offsetHeight;
    if (x + tw > r.width - 8) x = p.clientX - r.left - tw - 16;
    if (y + th > r.height - 8) y = p.clientY - r.top - th - 16;
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${Math.max(4, y)}px`;
  };
  useImperativeHandle(ref, () => ({
    show: (e, c) => {
      pending.current = { clientX: e.clientX, clientY: e.clientY };
      setContent(c);
      setOn(true);
      place();
    },
    hide: () => setOn(false),
  }));
  useEffect(() => {
    place();
  });
  return (
    <div ref={el} className={`tip${on ? " on" : ""}`} role="tooltip">
      {content}
    </div>
  );
}

/** A number that counts up on entry. */
export function CountUp({ value }: { value: number }) {
  const { reducedMotion: still } = useStage();
  const [shown, setShown] = useState(still ? value : 0);
  useEffect(() => {
    if (still) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 1000);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <>{(still ? value : shown).toLocaleString("en-US")}</>;
}

/** Words on the left, one graphic on the right. */
export function Two({ txt, vis }: { txt: ReactNode; vis: ReactNode }) {
  return (
    <>
      <div className="txt">{txt}</div>
      <div className="vis">{vis}</div>
    </>
  );
}

export function Solo({ children }: { children: ReactNode }) {
  return <div className="solo-in">{children}</div>;
}
