import { useEffect, useRef } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

/** Share of the distance left that the light covers in 1/60 second. */
const FOLLOW_DAMPING = 0.14;

/** Close enough to the pointer to stop moving, in pixels. */
const SETTLED_DISTANCE = 0.3;

/**
 * Lamplight that follows the mouse down the home page, like the light over a
 * verse in the reader (`passage/verse-glint.tsx`).
 *
 * It sits over the page without catching clicks. One layer brightens what is
 * under it, so the painting lights up; the other adds a faint warmth, for the
 * parts that are nearly black. The position goes straight to the element, so
 * moving the mouse renders nothing. Touch screens have no pointer to follow.
 */
export function LampLight() {
  const hasMouse = useMediaQuery("(hover: hover) and (pointer: fine)");
  return hasMouse ? <MouseLampLight /> : null;
}

function MouseLampLight() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const light = ref.current;
    if (!light) return;
    const reducesMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    let targetX = 0;
    let targetY = 0;
    let x = 0;
    let y = 0;
    let isLit = false;
    let last: number | undefined;
    let frame: number | null = null;

    const place = () => {
      light.style.setProperty("--lamp-x", `${x}px`);
      light.style.setProperty("--lamp-y", `${y}px`);
    };

    // Runs only while the light is catching up, not all the time.
    const tick = (time: number) => {
      const frames = ((time - (last ?? time - 1000 / 60)) / 1000) * 60;
      last = time;
      const share = 1 - (1 - FOLLOW_DAMPING) ** frames;
      x += (targetX - x) * share;
      y += (targetY - y) * share;
      place();
      const isSettled = Math.hypot(targetX - x, targetY - y) < SETTLED_DISTANCE;
      frame = isSettled ? null : requestAnimationFrame(tick);
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!isLit || reducesMotion) {
        // Light up under the mouse rather than sweeping in from where it was.
        x = targetX;
        y = targetY;
        place();
        isLit = true;
        light.dataset.lit = "";
        return;
      }
      if (frame === null) {
        last = undefined;
        frame = requestAnimationFrame(tick);
      }
    };

    const handlePointerLeave = () => {
      isLit = false;
      delete light.dataset.lit;
    };

    const page = document.documentElement;
    window.addEventListener("pointermove", handlePointerMove);
    page.addEventListener("pointerleave", handlePointerLeave);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      page.removeEventListener("pointerleave", handlePointerLeave);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} className="lamp-light" aria-hidden>
      <div className="lamp-light-reveal" />
      <div className="lamp-light-warmth" />
    </div>
  );
}
