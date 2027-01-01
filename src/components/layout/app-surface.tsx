import { useEffect, useRef, type ReactNode } from "react";
import { GRAIN_CONFIG } from "@/lib/candlelight-grain";

/** The full-window page the app sits on: theme, grain and candlelight. */
export function AppSurface({ children }: { children: ReactNode }) {
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const shell = shellRef.current;
    if (!GRAIN_CONFIG.grainLightFalloff || !shell) return;

    const root = document.documentElement;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        shell.style.setProperty(
          "--cl-light-x",
          `${(e.clientX / window.innerWidth) * 100}%`,
        );
        shell.style.setProperty(
          "--cl-light-y",
          `${(e.clientY / window.innerHeight) * 100}%`,
        );
      });
    };

    const onLeave = () => {
      cancelAnimationFrame(rafId);
      shell.style.removeProperty("--cl-light-x");
      shell.style.removeProperty("--cl-light-y");
    };

    document.addEventListener("mousemove", onMove);
    root.addEventListener("mouseleave", onLeave);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("mousemove", onMove);
      root.removeEventListener("mouseleave", onLeave);
      shell.style.removeProperty("--cl-light-x");
      shell.style.removeProperty("--cl-light-y");
    };
  }, []);

  return (
    <div
      ref={shellRef}
      data-feedback-capture-root
      className="flex flex-col h-screen w-screen overflow-hidden bg-background cl-theme cl-grain-full cl-grain-lightfalloff"
      style={
        {
          "--cl-grain-intensity": GRAIN_CONFIG.grainIntensity,
        } as React.CSSProperties
      }
    >
      {children}
    </div>
  );
}
