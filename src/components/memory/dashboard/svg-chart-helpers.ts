/**
 * Framework-free SVG helpers shared by the Memory dashboard charts.
 *
 * These build path strings and scale numbers into pixel space. All chart color
 * comes from the theme's `--chart-1..5` tokens (see `src/index.css`); reference
 * them with {@link chartColor} so light/dark theming works automatically.
 */

/** A theme chart color token, e.g. `var(--chart-2)`. `n` is clamped to 1..5. */
export function chartColor(n: number): string {
  const index = Math.min(5, Math.max(1, Math.round(n)));
  return `var(--chart-${index})`;
}

/** Practice heatmap cell: muted at 0, ramping chart-1 opacity otherwise. */
export function practiceCellStyle(
  count: number,
  max: number,
): { backgroundColor: string } {
  if (count <= 0) {
    return { backgroundColor: "var(--muted)" };
  }
  const intensity = max <= 0 ? 1 : 0.25 + 0.75 * (count / max);
  return {
    backgroundColor: `color-mix(in oklab, ${chartColor(1)} ${Math.round(
      intensity * 100,
    )}%, transparent)`,
  };
}

/** Linearly map `value` from `[dMin, dMax]` onto `[rMin, rMax]`. */
export function scaleLinear(
  value: number,
  dMin: number,
  dMax: number,
  rMin: number,
  rMax: number,
): number {
  if (dMax === dMin) return rMin;
  const t = (value - dMin) / (dMax - dMin);
  return rMin + t * (rMax - rMin);
}

/** Build a polyline `d` attribute from pixel-space points. */
export function linePath(points: readonly { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

/**
 * Build a filled-area `d` attribute for a line chart: the line across the top,
 * then down to and along a baseline. `baselineY` is the pixel y of the axis.
 */
export function areaPath(
  points: readonly { x: number; y: number }[],
  baselineY: number,
): string {
  if (points.length === 0) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath(points)} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}

/** "Fri, Oct 9", in the browser's time zone unless one is given. */
export function formatDay(dayStart: number, timeZone?: string): string {
  return new Date(dayStart).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
}

/** "Oct 9", for a chart's axis. */
export function formatDayTick(dayStart: number): string {
  return new Date(dayStart).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

/** Keeps a tooltip at `x` inside a chart `width` wide near its edges. */
export function tooltipTranslateX(x: number, width: number): string {
  if (x < 48) return "0%";
  if (x > width - 48) return "-100%";
  return "-50%";
}
