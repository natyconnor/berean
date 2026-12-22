import { DAY_MS, normalizeTimeZone, zonedDateKey } from "../day-time";
import type { LocalParts } from "./year-range";
import { localParts } from "./year-range";

export type StampedInstant = {
  localDate?: string;
  timeZone?: string;
  createdAt?: number;
  t?: number;
};

function instantOf(item: StampedInstant): number {
  return item.t ?? item.createdAt ?? 0;
}

/** Stamp zone, else legacy/fallback zone. */
export function stampZone(item: StampedInstant, fallbackZone: string): string {
  return item.timeZone ? normalizeTimeZone(item.timeZone) : fallbackZone;
}

/** Stamp date, else the instant in the item's (or fallback) zone. */
export function stampLocalDate(
  item: StampedInstant,
  fallbackZone: string,
): string {
  return (
    item.localDate ??
    zonedDateKey(instantOf(item), stampZone(item, fallbackZone))
  );
}

export function localDateInYear(localDate: string, year: number): boolean {
  return localDate >= `${year}-01-01` && localDate <= `${year}-12-31`;
}

/** Whole calendar days from `from` to `to` (`YYYY-MM-DD`), DST-safe. */
export function calendarDaysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / DAY_MS,
  );
}

export function stampInYear(
  item: StampedInstant,
  year: number,
  fallbackZone: string,
): boolean {
  return localDateInYear(stampLocalDate(item, fallbackZone), year);
}

/** Widen `[start, end)` by two UTC days on each side (UTC+14 vs UTC−12). */
export function widenCreatedAtRange(range: { start: number; end: number }): {
  start: number;
  end: number;
} {
  return { start: range.start - 2 * DAY_MS, end: range.end + 2 * DAY_MS };
}

export function resolveItemStamp(
  row: { localDate?: string; timeZone?: string; createdAt: number },
  legacyZone: string | undefined,
  viewerZone: string,
): { localDate: string; timeZone: string } {
  const timeZone = stampZone(row, legacyZone ?? viewerZone);
  return {
    localDate: row.localDate ?? zonedDateKey(row.createdAt, timeZone),
    timeZone,
  };
}

/** Calendar parts from the item's own zone and date; hour from the instant. */
export function stampedParts(
  item: StampedInstant,
  fallbackZone: string,
): LocalParts {
  const zone = stampZone(item, fallbackZone);
  const fromTs = localParts(instantOf(item), zone);
  const key = item.localDate;
  if (!key) return fromTs;
  const [year, month, day] = key.split("-").map(Number);
  const utcDay = Date.UTC(year, month - 1, day);
  return {
    year,
    month: month - 1,
    day,
    hour: fromTs.hour,
    weekday: new Date(utcDay).getUTCDay(),
    dayOfYear: Math.round((utcDay - Date.UTC(year, 0, 1)) / 86_400_000),
    key,
  };
}
