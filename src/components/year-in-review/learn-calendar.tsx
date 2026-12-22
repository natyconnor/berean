import type { CSSProperties } from "react";
import {
  LEARN_GUTTER_GAP_PX,
  LEARN_GUTTER_PX,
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
  const measured = w > 0 && h > 0;
  const metrics = measured
    ? learnSquareMetrics(grid.cols, grid.rows, w, h)
    : null;
  return (
    <div
      ref={ref}
      className={`learn-cal${still ? " still" : ""}`}
      aria-hidden="true"
      style={
        {
          "--cols": String(grid.cols),
          "--rows": String(grid.rows),
          "--gutter": `${LEARN_GUTTER_PX}px`,
          "--gutter-gap": `${LEARN_GUTTER_GAP_PX}px`,
          ...(metrics
            ? {
                "--s": `${metrics.size}px`,
                "--gap": `${metrics.gap}px`,
                "--rg": `${metrics.ringGap}px`,
                "--rt": `${metrics.ringGap + metrics.ring}px`,
                "--ring-spread": `${metrics.ringSpread}px`,
              }
            : {}),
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
