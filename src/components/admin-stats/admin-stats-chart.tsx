import { useCallback, useState, type PointerEvent } from "react";

import {
  formatChartTick,
  formatCount,
  formatDayCaption,
  formatPeriodCaption,
  niceTop,
  type AdminStatsGrouping,
  type AdminStatsPeriod,
} from "@/lib/admin-stats";
import {
  areaPath,
  linePath,
  scaleLinear,
  tooltipTranslateX,
} from "@/components/memory/dashboard/svg-chart-helpers";
import type { AdminStatsLine } from "./admin-stats-cards";

const VIEW_W = 300;
const VIEW_H = 128;
const PAD_TOP = 8;
const PAD_BOTTOM = 8;

function xForIndex(index: number, count: number): number {
  return count <= 1 ? VIEW_W / 2 : scaleLinear(index, 0, count - 1, 0, VIEW_W);
}

function pointerToViewX(
  event: { clientX: number },
  svg: SVGSVGElement,
): number {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0) return 0;
  return ((event.clientX - rect.left) / rect.width) * VIEW_W;
}

function hoverIndexFromX(x: number, count: number): number {
  if (count <= 1) return 0;
  const t = x / VIEW_W;
  return Math.min(count - 1, Math.max(0, Math.round(t * (count - 1))));
}

function pointsFor(
  periods: readonly AdminStatsPeriod[],
  line: AdminStatsLine,
  top: number,
): { x: number; y: number; index: number }[] {
  const points: { x: number; y: number; index: number }[] = [];
  periods.forEach((period, index) => {
    const value = line.value(period);
    if (value === null) return;
    points.push({
      x: xForIndex(index, periods.length),
      y: scaleLinear(value, 0, top, VIEW_H - PAD_BOTTOM, PAD_TOP),
      index,
    });
  });
  return points;
}

export function AdminStatsChart({
  name,
  grouping,
  periods,
  lines,
  latestIndex,
}: {
  name: string;
  grouping: AdminStatsGrouping;
  periods: readonly AdminStatsPeriod[];
  lines: readonly AdminStatsLine[];
  latestIndex: number;
}) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const values = periods.flatMap((period) =>
    lines
      .map((line) => line.value(period))
      .filter((value): value is number => value !== null),
  );
  const top = niceTop(Math.max(0, ...values));
  const latest = periods[latestIndex];
  const hovered = hoverIndex !== null ? periods[hoverIndex] : undefined;
  const hoverX =
    hoverIndex !== null ? xForIndex(hoverIndex, periods.length) : null;

  const onPointerMove = useCallback(
    (event: PointerEvent<SVGSVGElement>) => {
      if (event.pointerType === "touch") return;
      setHoverIndex(
        hoverIndexFromX(
          pointerToViewX(event, event.currentTarget),
          periods.length,
        ),
      );
    },
    [periods.length],
  );

  const summary = chartSummary(name, grouping, latest, lines, latestIndex);

  return (
    <div className="mt-3 flex h-32 gap-1.5">
      <div className="relative w-7 shrink-0" aria-hidden>
        <span
          className="absolute right-0 -translate-y-1/2 text-[10px] leading-none text-muted-foreground tabular-nums"
          style={{ top: PAD_TOP }}
        >
          {top}
        </span>
        <span
          className="absolute right-0 -translate-y-1/2 text-[10px] leading-none text-muted-foreground tabular-nums"
          style={{ top: VIEW_H - PAD_BOTTOM }}
        >
          0
        </span>
      </div>
      <div className="relative h-32 min-w-0 flex-1">
        <svg
          role="img"
          aria-label={summary}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          preserveAspectRatio="none"
          className="h-32 w-full cursor-crosshair"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <rect x={0} y={0} width={VIEW_W} height={VIEW_H} fill="transparent" />
          <line
            x1={0}
            y1={PAD_TOP}
            x2={VIEW_W}
            y2={PAD_TOP}
            stroke="var(--border)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={0}
            y1={VIEW_H - PAD_BOTTOM}
            x2={VIEW_W}
            y2={VIEW_H - PAD_BOTTOM}
            stroke="var(--border)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          {lines.map((line) => {
            const points = pointsFor(periods, line, top);
            const color = line.muted
              ? "var(--muted-foreground)"
              : "var(--primary)";
            const last = points[points.length - 1];
            return (
              <g key={line.id}>
                {!line.muted && points.length >= 2 ? (
                  <path
                    d={areaPath(points, VIEW_H - PAD_BOTTOM)}
                    fill="var(--primary)"
                    opacity={0.12}
                  />
                ) : null}
                {points.length >= 2 ? (
                  <path
                    d={linePath(points)}
                    fill="none"
                    stroke={color}
                    strokeWidth={line.muted ? 1.5 : 2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={line.dashed ? "4 3" : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}
                {last && hoverIndex === null ? (
                  <circle
                    cx={last.x}
                    cy={last.y}
                    r={2.5}
                    fill={color}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}
                {points.length === 1 ? (
                  <circle
                    cx={points[0].x}
                    cy={points[0].y}
                    r={2.5}
                    fill={color}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}
              </g>
            );
          })}
          {hoverX !== null ? (
            <line
              x1={hoverX}
              y1={PAD_TOP}
              x2={hoverX}
              y2={VIEW_H - PAD_BOTTOM}
              stroke="var(--primary)"
              strokeWidth={1}
              strokeOpacity={0.45}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {hoverIndex !== null
            ? lines.map((line) => {
                const hoveredPeriod = periods[hoverIndex];
                if (!hoveredPeriod) return null;
                const value = line.value(hoveredPeriod);
                if (value === null) return null;
                return (
                  <circle
                    key={line.id}
                    cx={hoverX ?? 0}
                    cy={scaleLinear(
                      value,
                      0,
                      top,
                      VIEW_H - PAD_BOTTOM,
                      PAD_TOP,
                    )}
                    r={2.5}
                    fill={
                      line.muted ? "var(--muted-foreground)" : "var(--primary)"
                    }
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })
            : null}
        </svg>
        {hovered && hoverX !== null ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-20 w-max rounded-md bg-foreground px-3 py-1.5 text-xs text-background tabular-nums"
            style={{
              left: `${(hoverX / VIEW_W) * 100}%`,
              top: "12px",
              transform: `translateX(${tooltipTranslateX(hoverX, VIEW_W)})`,
            }}
          >
            <div>{formatPeriodCaption(grouping, hovered.key)}</div>
            {lines.map((line) => {
              const value = line.value(hovered);
              return (
                <div key={line.id} className="font-medium">
                  {line.label}: {value === null ? "–" : formatCount(value)}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AdminStatsChartAxis({
  grouping,
  periods,
}: {
  grouping: AdminStatsGrouping;
  periods: readonly AdminStatsPeriod[];
}) {
  const first = periods[0];
  const last = periods[periods.length - 1];
  if (!first || !last) return null;
  return (
    <div className="mt-1.5 flex justify-between pl-[34px] text-[10px] text-muted-foreground">
      <span>{formatChartTick(grouping, first.key)}</span>
      {periods.length > 1 ? (
        <span>{formatChartTick(grouping, last.key)}</span>
      ) : null}
    </div>
  );
}

function chartSummary(
  name: string,
  grouping: AdminStatsGrouping,
  latest: AdminStatsPeriod | undefined,
  lines: readonly AdminStatsLine[],
  latestIndex: number,
): string {
  const by =
    grouping === "day" ? "day" : grouping === "week" ? "week" : "month";
  if (!latest || latestIndex < 0) {
    return `${name} by ${by}.`;
  }
  const caption =
    grouping === "week"
      ? formatDayCaption(latest.key)
      : formatPeriodCaption(grouping, latest.key);
  const parts = lines.map((line) => {
    const value = line.value(latest);
    return value === null
      ? `${line.label.toLowerCase()} –`
      : `${formatCount(value)} ${line.label.toLowerCase()}`;
  });
  if (lines.length === 1) {
    return `${name} by ${by}. Latest ${by}, ${caption}: ${parts[0]}.`;
  }
  return `${name} by ${by}. Latest ${by}, ${caption}: ${parts.join(", ")}.`;
}
