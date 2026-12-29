import { normalizeTimeZone, startOfZonedDate } from "../day-time";

/**
 * Calendar-year bounds and local date parts for the Year in review. Pure and
 * framework-free: the Convex queries use {@link zonedYearRange} to bound their
 * index ranges, and the client builders use {@link localParts}.
 */

/** `[start, end)` of the calendar year in `timeZone`. */
export function zonedYearRange(
  year: number,
  timeZone: string,
): { start: number; end: number } {
  const zone = normalizeTimeZone(timeZone);
  return {
    start: startOfZonedDate(`${year}-01-01`, zone),
    end: startOfZonedDate(`${year + 1}-01-01`, zone),
  };
}

export type LocalParts = {
  year: number;
  /** 0–11 */
  month: number;
  /** 1–31 */
  day: number;
  /** 0–23 */
  hour: number;
  /** 0 = Sunday */
  weekday: number;
  /** 0-based day of the year */
  dayOfYear: number;
  /** `YYYY-MM-DD` */
  key: string;
};

const partFormatters = new Map<string, Intl.DateTimeFormat>();

function partFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = partFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    });
    partFormatters.set(timeZone, f);
  }
  return f;
}

/** Local calendar parts of `ts` in `timeZone`. */
export function localParts(ts: number, timeZone: string): LocalParts {
  const tz = normalizeTimeZone(timeZone);
  const parts = partFormatter(tz).formatToParts(new Date(ts));
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = get("year");
  const month = get("month") - 1;
  const day = get("day");
  const hour = get("hour") % 24;
  const utcDay = Date.UTC(year, month, day);
  return {
    year,
    month,
    day,
    hour,
    weekday: new Date(utcDay).getUTCDay(),
    dayOfYear: Math.round((utcDay - Date.UTC(year, 0, 1)) / 86_400_000),
    key: `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

/** First day-of-year index of each month, plus the year length at the end. */
export function monthStarts(year: number): number[] {
  const out: number[] = [];
  for (let m = 0; m <= 12; m++) {
    out.push(Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 864e5));
  }
  return out;
}

/** Month (0–11) of a day-of-year index. */
export function monthOfDay(year: number, dayOfYear: number): number {
  return new Date(Date.UTC(year, 0, 1 + dayOfYear)).getUTCMonth();
}

/** Weekday (0 = Sunday) of a day-of-year index. */
export function weekdayOfDay(year: number, dayOfYear: number): number {
  return new Date(Date.UTC(year, 0, 1 + dayOfYear)).getUTCDay();
}

export const MONTHS_SHORT = [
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
] as const;

export const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** "Mar 9" for a day-of-year index. */
export function dayLabel(year: number, dayOfYear: number): string {
  const d = new Date(Date.UTC(year, 0, 1 + dayOfYear));
  return `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
