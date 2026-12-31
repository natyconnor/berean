import { describe, expect, it } from "vitest";
import { HOUR_MS } from "./day-time";
import {
  civilWeekdaySunday0,
  formatChartTick,
  formatCount,
  formatPeriodCaption,
  groupAdminDailyRows,
  latestPeriodIndex,
  niceTop,
  pacificDateKey,
  periodKey,
  shiftPacificDate,
  startOfPacificDate,
  startOfWeekSunday,
  type AdminDailyRow,
} from "./admin-stats";

function row(day: string, patch: Partial<AdminDailyRow> = {}): AdminDailyRow {
  return {
    day,
    signups: 0,
    notes: 0,
    highlights: 0,
    verseLinks: 0,
    practiceTries: 0,
    versesMemorized: 0,
    versesMastered: 0,
    passagesMemorized: 0,
    passagesMastered: 0,
    activeUserIds: [],
    practiceUserIds: [],
    ...patch,
  };
}

describe("Pacific days", () => {
  it("puts instants just before and after Pacific midnight on different days", () => {
    const midnight = startOfPacificDate("2026-06-15");
    expect(pacificDateKey(midnight - 1)).toBe("2026-06-14");
    expect(pacificDateKey(midnight)).toBe("2026-06-15");
    expect(pacificDateKey(midnight + 1)).toBe("2026-06-15");
  });

  it("keeps the spring-forward DST day 23 hours (2026-03-08)", () => {
    const start = startOfPacificDate("2026-03-08");
    const next = startOfPacificDate("2026-03-09");
    expect(next - start).toBe(23 * HOUR_MS);
    expect(pacificDateKey(next - 1)).toBe("2026-03-08");
    expect(pacificDateKey(next)).toBe("2026-03-09");
  });

  it("keeps the fall-back DST day 25 hours (2026-11-01)", () => {
    const start = startOfPacificDate("2026-11-01");
    const next = startOfPacificDate("2026-11-02");
    expect(next - start).toBe(25 * HOUR_MS);
    expect(pacificDateKey(next - 1)).toBe("2026-11-01");
    expect(pacificDateKey(next)).toBe("2026-11-02");
  });
});

describe("Sunday weeks", () => {
  it("starts each week on Sunday, including around a month change", () => {
    expect(civilWeekdaySunday0("2026-12-27")).toBe(0);
    expect(startOfWeekSunday("2026-12-27")).toBe("2026-12-27");
    expect(startOfWeekSunday("2026-12-26")).toBe("2026-12-20");
    expect(startOfWeekSunday("2027-01-02")).toBe("2026-12-27");
    expect(periodKey("2026-12-26", "week")).toBe("2026-12-20");
    expect(periodKey("2026-03-08", "week")).toBe("2026-03-08");
    expect(periodKey("2026-11-01", "week")).toBe("2026-11-01");
  });
});

describe("groupAdminDailyRows", () => {
  it("unions people once per week and month (A4)", () => {
    const rows = [
      row("2026-12-21", { notes: 2, activeUserIds: ["a", "b"] }),
      row("2026-12-22", { notes: 3, activeUserIds: ["a", "c"] }),
      row("2026-12-28", { notes: 1, activeUserIds: ["a"] }),
    ];
    const weeks = groupAdminDailyRows(rows, "week");
    expect(weeks).toEqual([
      expect.objectContaining({
        key: "2026-12-20",
        notes: 5,
        activeUsers: 3,
      }),
      expect.objectContaining({
        key: "2026-12-27",
        notes: 1,
        activeUsers: 1,
      }),
    ]);
    const months = groupAdminDailyRows(rows, "month");
    expect(months).toEqual([
      expect.objectContaining({
        key: "2026-12-01",
        notes: 6,
        activeUsers: 3,
      }),
    ]);
  });

  it("omits visitors until a day in the period has them, then counts zero", () => {
    const before = groupAdminDailyRows(
      [row("2026-12-01", { activeUserIds: ["a"] })],
      "day",
    );
    expect(before[0]?.visitors).toBeNull();
    const after = groupAdminDailyRows(
      [row("2026-12-02", { visitorUserIds: [] })],
      "day",
    );
    expect(after[0]?.visitors).toBe(0);
    const mixed = groupAdminDailyRows(
      [
        row("2026-12-20", { activeUserIds: ["a"] }),
        row("2026-12-21", { visitorUserIds: ["a", "b"] }),
      ],
      "week",
    );
    expect(mixed[0]?.visitors).toBe(2);
  });
});

describe("latestPeriodIndex", () => {
  it("uses yesterday for Day, and the current week or month when they have a saved day", () => {
    const days = [{ key: "2026-12-28" }, { key: "2026-12-29" }];
    expect(latestPeriodIndex(days, "day", "2026-12-30")).toBe(1);
    const weeks = [{ key: "2026-12-20" }, { key: "2026-12-27" }];
    expect(latestPeriodIndex(weeks, "week", "2026-12-30")).toBe(1);
    const months = [{ key: "2026-11-01" }, { key: "2026-12-01" }];
    expect(latestPeriodIndex(months, "month", "2026-12-30")).toBe(1);
  });

  it("shows the last finished week on a Sunday with no saved day this week", () => {
    const weeks = [{ key: "2026-12-13" }, { key: "2026-12-20" }];
    expect(latestPeriodIndex(weeks, "week", "2026-12-27")).toBe(1);
  });

  it("shows the last finished month on the 1st with no saved day this month", () => {
    const months = [{ key: "2026-10-01" }, { key: "2026-11-01" }];
    expect(latestPeriodIndex(months, "month", "2026-12-01")).toBe(1);
  });
});

describe("captions and scale", () => {
  it("names Day, Week and Month periods", () => {
    expect(formatPeriodCaption("day", "2026-12-29")).toBe("Dec 29");
    expect(formatPeriodCaption("week", "2026-12-27")).toBe("Week of Dec 27");
    expect(formatPeriodCaption("month", "2026-12-01")).toBe("December 2026");
    expect(formatChartTick("month", "2026-12-01")).toBe("Dec 2026");
  });

  it("rounds the shared top value and formats thousands", () => {
    expect(niceTop(0)).toBe(1);
    expect(niceTop(3)).toBe(5);
    expect(niceTop(11)).toBe(20);
    expect(formatCount(1234)).toBe("1,234");
  });

  it("shifts a civil date without a fixed 24h step", () => {
    expect(shiftPacificDate("2026-03-08", 1)).toBe("2026-03-09");
    expect(shiftPacificDate("2026-11-01", 1)).toBe("2026-11-02");
  });
});
