import { daysInYear, localParts } from "./year-range";

/**
 * Year, zone and clock shared by every builder. The zone is the viewer's: a
 * stamped item keeps its own day, so read its date with `stampedParts`.
 */
export type YearInReviewClock = {
  year: number;
  timeZone: string;
  now: number;
  /** Days in the year. */
  days: number;
  /** Day-of-year of `now`, clamped to the year (the last day with data). */
  today: number;
};

export function makeClock(
  year: number,
  timeZone: string,
  now: number,
): YearInReviewClock {
  const days = daysInYear(year);
  const nowParts = localParts(now, timeZone);
  const today =
    nowParts.year < year
      ? -1
      : nowParts.year > year
        ? days - 1
        : nowParts.dayOfYear;
  return { year, timeZone, now, days, today };
}
