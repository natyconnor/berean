import type { CSSProperties } from "react";
import {
  buildLearnGrid,
  learnGridMotion,
  learnSquareMetrics,
} from "@/lib/year-in-review/learn-grid";
import { useSize, useStage } from "./stage-api";

export function LearnCalendar({
  memorizedDays,
  masteredDays,
}: {
  memorizedDays: number;
  masteredDays: number | null;
}) {
  const { reducedMotion, anim } = useStage();
  const still = reducedMotion || !anim;
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const grid = buildLearnGrid(memorizedDays, masteredDays);
  const motion = still ? null : learnGridMotion(grid);
  const metrics =
    w > 0 && h > 0
      ? learnSquareMetrics(grid.cols, grid.rows, w, h)
      : { size: 16, gap: 3, ringGap: 2, ring: 3.5, gutter: 28 };
  return (
    <div
      ref={ref}
      className={`learn-cal${still ? " still" : ""}`}
      aria-hidden="true"
      style={
        {
          "--cols": String(grid.cols),
          "--rows": String(grid.rows),
          "--s": `${metrics.size}px`,
          "--gap": `${metrics.gap}px`,
          "--gutter": `${metrics.gutter}px`,
          "--rg": `${metrics.ringGap}px`,
          "--rt": `${metrics.ringGap + metrics.ring}px`,
        } as CSSProperties
      }
    >
      <div className="learn-cal-inner">
        <p className="learn-day1">Day 1</p>
        <div className="learn-cal-body">
          <div className="learn-cal-gutter">
            {grid.gutter.map((day, row) => (
              <span key={row}>{day ?? ""}</span>
            ))}
          </div>
          <div className="learn-cal-grid">
            {grid.squares.map((sq, i) => {
              const delays = motion?.[i];
              return (
                <i
                  key={sq.day}
                  className={`learn-sq ${sq.fill}`}
                  data-learn-day={sq.day}
                  data-learn-fill={sq.fill}
                  data-learn-ring={sq.ring ?? undefined}
                  style={
                    delays
                      ? ({
                          "--appear": `${delays.appearMs}ms`,
                          "--light": `${delays.lightMs}ms`,
                          "--ring": `${delays.ringMs}ms`,
                          "--exit": `${delays.exitMs}ms`,
                        } as CSSProperties)
                      : undefined
                  }
                >
                  {sq.ring ? (
                    <span className={`learn-ring ${sq.ring}`} />
                  ) : null}
                </i>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
