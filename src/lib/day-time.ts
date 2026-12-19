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

/**
 * UTC instant of local midnight for the calendar day containing `ts` in
 * `timeZone`. Binary-searches across the ±14h window around the UTC date so
 * DST gaps/overlaps still resolve to the true local midnight.
 */
export function startOfZonedDay(ts: number, timeZone: string): number {
  const key = zonedDateKey(ts, timeZone);
  const [year, month, day] = key.split("-").map(Number);
  const utcGuess = Date.UTC(year, month - 1, day);
  let lo = utcGuess - 14 * HOUR_MS;
  let hi = utcGuess + 14 * HOUR_MS;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (zonedDateKey(mid, timeZone) < key) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** @deprecated Prefer {@link startOfZonedDay} with an explicit zone. */
export function startOfUtcDay(ts: number): number {
  return startOfZonedDay(ts, "UTC");
}
