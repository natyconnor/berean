/**
 * Day and time primitives shared by the memory scheduler, the progress
 * dashboard and the Convex queries. Framework-free (no Convex, no React).
 *
 * The codebase has two models of "the learner's day", and they are kept apart
 * on purpose:
 *
 * - **IANA zone** (this module): `startOfZonedDay(ts, "America/Los_Angeles")`
 *   finds the true local midnight, including DST transitions, by formatting
 *   with `Intl`. Use it wherever the client supplied a `timeZone` name: due
 *   dates in the scheduler, the dashboard's per-day buckets and streaks.
 *   Convex queries cannot read the viewer's zone, so the client passes it.
 * - **Fixed UTC offset**: `localDayIndex` / `localDayStart` in
 *   `passage-frontier.ts` / `memory-goals.ts` (and the scheduler's offset
 *   fallback) take `tzOffsetMinutes` from `Date.prototype.getTimezoneOffset()`
 *   and floor `now - offset` by {@link DAY_MS}. That gives a cheap integer
 *   day number for "same day?" comparisons (goal pacing, passage frontier),
 *   but it applies today's offset to every day it compares, so day
 *   boundaries on the far side of a DST change are off by the shift.
 *   `passageTodayKey` uses the IANA date when a zone is supplied (same
 *   numbering as `localDayIndex`) and falls back to the offset otherwise.
 */

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>();

function dateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateKeyFormatters.get(timeZone);
  if (!formatter) {
    // en-CA yields stable YYYY-MM-DD keys that sort lexicographically by date.
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dateKeyFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Fall back to UTC when the zone string is missing or rejected by Intl. */
export function normalizeTimeZone(timeZone: string | undefined): string {
  if (!timeZone) return "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/** Calendar `YYYY-MM-DD` for `ts` in `timeZone`. */
export function zonedDateKey(ts: number, timeZone: string): string {
  return dateKeyFormatter(timeZone).format(new Date(ts));
}

const MINUTE_MS = 60_000;

/** Midnights already found, by zone and date. Each one is a fixed fact. */
const dayStartCache = new Map<string, number>();
/** About five years of days in one zone; then the cache starts over. */
const DAY_START_CACHE_LIMIT = 2_000;

/** UTC instant of local midnight for the calendar day containing `ts`. */
export function startOfZonedDay(ts: number, timeZone: string): number {
  return startOfZonedDate(zonedDateKey(ts, timeZone), timeZone);
}

/**
 * UTC instant of local midnight for the calendar day `key` (`YYYY-MM-DD`) in
 * `timeZone`. Binary-searches across the ±14h window around the UTC date so
 * DST gaps/overlaps still resolve to the true local midnight. The search steps
 * by whole minutes: every zone's offset has been a whole number of minutes
 * since 1972.
 */
export function startOfZonedDate(key: string, timeZone: string): number {
  const cacheKey = `${timeZone} ${key}`;
  const cached = dayStartCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const [year, month, day] = key.split("-").map(Number);
  const windowStart = Date.UTC(year, month - 1, day) - 14 * HOUR_MS;
  let lo = 0;
  let hi = (28 * HOUR_MS) / MINUTE_MS;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (zonedDateKey(windowStart + mid * MINUTE_MS, timeZone) < key) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const dayStart = windowStart + lo * MINUTE_MS;
  if (dayStartCache.size >= DAY_START_CACHE_LIMIT) dayStartCache.clear();
  dayStartCache.set(cacheKey, dayStart);
  return dayStart;
}
