import { DAY_MS, HOUR_MS, startOfZonedDate, zonedDateKey } from "./day-time";

/** Every admin stats day is this zone, for every account. */
export const PACIFIC_TIME_ZONE = "America/Los_Angeles";

export const ADMIN_STATS_GROUPINGS = ["day", "week", "month"] as const;

export type AdminStatsGrouping = (typeof ADMIN_STATS_GROUPINGS)[number];

export type AdminDailyRow = {
  day: string;
  signups: number;
  notes: number;
  highlights: number;
  verseLinks: number;
  practiceTries: number;
  versesMemorized: number;
  versesMastered: number;
  passagesMemorized: number;
  passagesMastered: number;
  activeUserIds: readonly string[];
  practiceUserIds: readonly string[];
  visitorUserIds?: readonly string[];
};

export type AdminStatsPeriod = {
  key: string;
  signups: number;
  notes: number;
  highlights: number;
  verseLinks: number;
  practiceTries: number;
  versesMemorized: number;
  versesMastered: number;
  passagesMemorized: number;
  passagesMastered: number;
  activeUsers: number;
  practiceUsers: number;
  visitors: number | null;
};

const EVENT_KEYS = [
  "signups",
  "notes",
  "highlights",
  "verseLinks",
  "practiceTries",
  "versesMemorized",
  "versesMastered",
  "passagesMemorized",
  "passagesMastered",
] as const;

const emptyPeriod = (key: string): AdminStatsPeriod => ({
  key,
  signups: 0,
  notes: 0,
  highlights: 0,
  verseLinks: 0,
  practiceTries: 0,
  versesMemorized: 0,
  versesMastered: 0,
  passagesMemorized: 0,
  passagesMastered: 0,
  activeUsers: 0,
  practiceUsers: 0,
  visitors: null,
});

/** Pacific `YYYY-MM-DD` for `ts`. */
export function pacificDateKey(ts: number): string {
  return zonedDateKey(ts, PACIFIC_TIME_ZONE);
}

/** UTC instant of Pacific midnight for `day`. */
export function startOfPacificDate(day: string): number {
  return startOfZonedDate(day, PACIFIC_TIME_ZONE);
}

/**
 * Civil-date weekday, 0 = Sunday. A `YYYY-MM-DD` calendar date has the same
 * weekday in every zone.
 */
export function civilWeekdaySunday0(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date, 12)).getUTCDay();
}

/** Next or previous Pacific calendar day. Uses noon so DST 23/25h days work. */
export function shiftPacificDate(day: string, days: number): string {
  const noon = startOfPacificDate(day) + 12 * HOUR_MS;
  return pacificDateKey(noon + days * DAY_MS);
}

export function startOfWeekSunday(day: string): string {
  return shiftPacificDate(day, -civilWeekdaySunday0(day));
}

export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function periodKey(day: string, grouping: AdminStatsGrouping): string {
  switch (grouping) {
    case "day":
      return day;
    case "week":
      return startOfWeekSunday(day);
    case "month":
      return startOfMonth(day);
  }
}

function uniqueCount(ids: ReadonlySet<string> | undefined): number {
  return ids?.size ?? 0;
}

function addIds(into: Set<string>, ids: readonly string[]): void {
  for (const id of ids) into.add(id);
}

/** Group saved daily rows. Weeks start Sunday. Unique people are unioned. */
export function groupAdminDailyRows(
  rows: readonly AdminDailyRow[],
  grouping: AdminStatsGrouping,
): AdminStatsPeriod[] {
  const ordered = [...rows].sort((a, b) => (a.day < b.day ? -1 : 1));
  const periods: AdminStatsPeriod[] = [];
  const byKey = new Map<
    string,
    {
      period: AdminStatsPeriod;
      active: Set<string>;
      practice: Set<string>;
      visitors: Set<string> | null;
    }
  >();

  for (const row of ordered) {
    const key = periodKey(row.day, grouping);
    let bucket = byKey.get(key);
    if (!bucket) {
      const period = emptyPeriod(key);
      bucket = {
        period,
        active: new Set(),
        practice: new Set(),
        visitors: row.visitorUserIds === undefined ? null : new Set(),
      };
      byKey.set(key, bucket);
      periods.push(period);
    }
    for (const field of EVENT_KEYS) {
      bucket.period[field] += row[field];
    }
    addIds(bucket.active, row.activeUserIds);
    addIds(bucket.practice, row.practiceUserIds);
    if (row.visitorUserIds !== undefined) {
      bucket.visitors ??= new Set();
      addIds(bucket.visitors, row.visitorUserIds);
    }
  }

  for (const bucket of byKey.values()) {
    bucket.period.activeUsers = uniqueCount(bucket.active);
    bucket.period.practiceUsers = uniqueCount(bucket.practice);
    bucket.period.visitors =
      bucket.visitors === null ? null : uniqueCount(bucket.visitors);
  }
  return periods;
}

/**
 * Latest period: Day is yesterday's saved row; Week and Month are the current
 * period so far, or the last finished one when today is a Sunday or the 1st
 * with no saved day in the current period.
 */
export function latestPeriodIndex(
  periods: readonly { key: string }[],
  grouping: AdminStatsGrouping,
  today: string,
): number {
  if (periods.length === 0) return -1;
  if (grouping === "day") {
    const yesterday = shiftPacificDate(today, -1);
    const exact = periods.findIndex((period) => period.key === yesterday);
    if (exact >= 0) return exact;
    for (let i = periods.length - 1; i >= 0; i -= 1) {
      const key = periods[i]?.key;
      if (key !== undefined && key < today) return i;
    }
    return periods.length - 1;
  }

  const current = periodKey(today, grouping);
  const exact = periods.findIndex((period) => period.key === current);
  if (exact >= 0) return exact;
  for (let i = periods.length - 1; i >= 0; i -= 1) {
    const key = periods[i]?.key;
    if (key !== undefined && key < current) return i;
  }
  return periods.length - 1;
}

const monthDayFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const monthYearFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const longMonthYearFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Format a `YYYY-MM-DD` without shifting the civil date. */
function utcNoon(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date, 12));
}

export function formatDayCaption(day: string): string {
  return monthDayFormat.format(utcNoon(day));
}

export function formatWeekCaption(weekStart: string): string {
  return `Week of ${formatDayCaption(weekStart)}`;
}

export function formatMonthCaption(monthStart: string): string {
  return longMonthYearFormat.format(utcNoon(monthStart));
}

export function formatPeriodCaption(
  grouping: AdminStatsGrouping,
  key: string,
): string {
  switch (grouping) {
    case "day":
      return formatDayCaption(key);
    case "week":
      return formatWeekCaption(key);
    case "month":
      return formatMonthCaption(key);
  }
}

export function formatChartTick(
  grouping: AdminStatsGrouping,
  key: string,
): string {
  switch (grouping) {
    case "day":
    case "week":
      return formatDayCaption(key);
    case "month":
      return monthYearFormat.format(utcNoon(key));
  }
}

/** Axis top value: 1, 2, 5, 10, 20, 50, … */
export function niceTop(max: number): number {
  if (max <= 0) return 1;
  const exp = Math.floor(Math.log10(max));
  const mag = 10 ** exp;
  const n = max / mag;
  if (n <= 1) return mag;
  if (n <= 2) return 2 * mag;
  if (n <= 5) return 5 * mag;
  return 10 * mag;
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}
