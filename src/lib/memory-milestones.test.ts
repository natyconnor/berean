import { describe, expect, it } from "vitest";

import { passageMomentDays } from "./memory-milestones";
import { DAY_MS } from "./memory-scheduler";

const MONDAY_9AM_UTC = Date.UTC(2026, 9, 12, 9, 0, 0);
const UTC = () => 0;

describe("passageMomentDays", () => {
  it("counts the start day and today", () => {
    expect(
      passageMomentDays(MONDAY_9AM_UTC, MONDAY_9AM_UTC + 60_000, UTC),
    ).toBe(1);
    expect(
      passageMomentDays(MONDAY_9AM_UTC, MONDAY_9AM_UTC + 2 * DAY_MS, UTC),
    ).toBe(3);
  });

  it("follows local midnights", () => {
    // 11pm Monday in UTC-7 to 1am Tuesday local is two calendar days.
    const lateMonday = Date.UTC(2026, 9, 13, 6, 0, 0);
    const earlyTuesday = lateMonday + 2 * 60 * 60 * 1000;
    expect(passageMomentDays(lateMonday, earlyTuesday, () => 420)).toBe(2);
    expect(passageMomentDays(lateMonday, earlyTuesday, UTC)).toBe(1);
  });

  it("counts the same days when the clocks change in between", () => {
    // The suite runs in Los Angeles time.
    const offsetAt = (at: number) => new Date(at).getTimezoneOffset();
    const days = (from: Date, to: Date) =>
      passageMomentDays(from.getTime(), to.getTime(), offsetAt);
    // Fall back: Friday Oct 30, 12:30 AM to Monday Nov 2.
    expect(days(new Date(2026, 9, 30, 0, 30), new Date(2026, 10, 2, 9))).toBe(
      4,
    );
    // Spring forward: Friday Mar 12, 11:30 PM to Monday Mar 15.
    expect(days(new Date(2027, 2, 12, 23, 30), new Date(2027, 2, 15, 9))).toBe(
      4,
    );
  });

  it("never drops below one day", () => {
    expect(
      passageMomentDays(MONDAY_9AM_UTC + DAY_MS, MONDAY_9AM_UTC, UTC),
    ).toBe(1);
  });

  it("counts from Start over when the passage was reset", () => {
    expect(
      passageMomentDays(
        MONDAY_9AM_UTC,
        MONDAY_9AM_UTC + 10 * DAY_MS,
        UTC,
        MONDAY_9AM_UTC + 8 * DAY_MS,
      ),
    ).toBe(3);
  });
});
