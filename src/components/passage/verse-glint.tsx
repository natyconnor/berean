import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type Ref,
} from "react";

const WARM_DELAY_MS = 800;

/** The verse row passes its pointer events on through these. */
export interface VerseGlintHandle {
  enter: () => void;
  move: (event: MouseEvent<HTMLElement>) => void;
  leave: () => void;
}

/**
 * The candlelight that follows the pointer over a verse row.
 *
 * It holds its own state, so hovering renders this and not the row. The
 * position goes straight to CSS variables, on an element with nothing else
 * inside, so moving the pointer renders nothing and restyles only the light.
 */
export function VerseGlint({
  ref,
  enabled,
  isExpanded,
}: {
  ref: Ref<VerseGlintHandle>;
  /** Off while the row shows a selection, focus or passage color instead. */
  enabled: boolean;
  isExpanded: boolean;
}) {
  const lightRef = useRef<HTMLDivElement>(null);
  const warmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isLit, setIsLit] = useState(false);
  const [isWarmed, setIsWarmed] = useState(false);

  useImperativeHandle(ref, () => {
    const stopWarming = () => {
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
      warmTimerRef.current = null;
    };
    return {
      enter: () => {
        if (!enabled) return;
        stopWarming();
        warmTimerRef.current = setTimeout(
          () => setIsWarmed(true),
          WARM_DELAY_MS,
        );
      },
      move: (event) => {
        const light = lightRef.current;
        if (!enabled || !light) return;
        const row = event.currentTarget.getBoundingClientRect();
        light.style.setProperty("--glint-x", `${event.clientX - row.left}px`);
        light.style.setProperty("--glint-y", `${event.clientY - row.top}px`);
        setIsLit(true);
      },
      leave: () => {
        stopWarming();
        setIsLit(false);
        setIsWarmed(false);
      },
    };
  }, [enabled]);

  useEffect(
    () => () => {
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
    },
    [],
  );

  const glow = (size: string, color: string) =>
    isLit
      ? `radial-gradient(ellipse ${size} at var(--glint-x) var(--glint-y), var(${color}), transparent 70%)`
      : undefined;

  return (
    <div ref={lightRef} className="contents rounded-[inherit]" aria-hidden>
      {enabled && (
        <>
          <div
            className="absolute inset-0 pointer-events-none rounded-[inherit] overflow-hidden"
            style={{
              backgroundImage: glow(
                isExpanded ? "360px 240px" : "220px 140px",
                "--cl-glint",
              ),
              opacity: isLit ? 1 : 0,
              transition: isLit
                ? "opacity 150ms ease-out"
                : "opacity 200ms ease-out",
            }}
          />
          <div
            className="absolute inset-0 pointer-events-none rounded-[inherit] overflow-hidden"
            style={{
              backgroundImage: glow(
                isExpanded ? "500px 340px" : "320px 210px",
                "--cl-glint-warm",
              ),
              opacity: isWarmed ? 1 : 0,
              transition: "opacity 2.5s ease-out",
            }}
          />
        </>
      )}
      {!isExpanded && (
        <div
          className="cl-verse-specular-strip rounded-[inherit]"
          style={
            enabled && isLit
              ? ({ "--specular-x": "var(--glint-x)" } as CSSProperties)
              : undefined
          }
        />
      )}
    </div>
  );
}
