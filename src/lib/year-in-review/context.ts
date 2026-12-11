import { daysInYear, localParts, type LocalParts } from "./year-range";

/** Year, zone and clock shared by every builder, with a memoized day lookup. */
export type YirClock = {
  year: number;
  timeZone: string;
  now: number;
  /** Days in the year. */
  days: number;
  /** Day-of-year of `now`, clamped to the year (the last day with data). */
  today: number;
  parts: (ts: number) => LocalParts;
  /** Day-of-year of `ts` (may fall outside 0..days-1 for other years). */
  day: (ts: number) => number;
  month: (ts: number) => number;
};

export function makeClock(
  year: number,
  timeZone: string,
  now: number,
): YirClock {
  const cache = new Map<number, LocalParts>();
  const parts = (ts: number) => {
    let p = cache.get(ts);
    if (!p) {
      p = localParts(ts, timeZone);
      cache.set(ts, p);
    }
    return p;
  };
  const days = daysInYear(year);
  const nowParts = parts(now);
  const today =
    nowParts.year < year
      ? -1
      : nowParts.year > year
        ? days - 1
        : nowParts.dayOfYear;
  const day = (ts: number) => {
    const p = parts(ts);
    if (p.year === year) return p.dayOfYear;
    return p.year < year ? -1 : days;
  };
  return {
    year,
    timeZone,
    now,
    days,
    today,
    parts,
    day,
    month: (ts) => parts(ts).month,
  };
}
