import { describe, expect, it } from "vitest";

import { passageMomentDays } from "./memory-milestones";
import { DAY_MS } from "./memory-scheduler";

const MONDAY_9AM_UTC = Date.UTC(2026, 9, 12, 9, 0, 0);

describe("passageMomentDays", () => {
  it("counts the start day and today", () => {
    expect(passageMomentDays(MONDAY_9AM_UTC, MONDAY_9AM_UTC + 60_000, 0)).toBe(
      1,
    );
    expect(
      passageMomentDays(MONDAY_9AM_UTC, MONDAY_9AM_UTC + 2 * DAY_MS, 0),
    ).toBe(3);
  });

  it("follows local midnights", () => {
    // 11pm Monday in UTC-7 to 1am Tuesday local is two calendar days.
    const lateMonday = Date.UTC(2026, 9, 13, 6, 0, 0);
    const earlyTuesday = lateMonday + 2 * 60 * 60 * 1000;
    expect(passageMomentDays(lateMonday, earlyTuesday, 420)).toBe(2);
    expect(passageMomentDays(lateMonday, earlyTuesday, 0)).toBe(1);
  });

  it("never drops below one day", () => {
    expect(passageMomentDays(MONDAY_9AM_UTC + DAY_MS, MONDAY_9AM_UTC, 0)).toBe(
      1,
    );
  });

  it("counts from Start over when the passage was reset", () => {
    expect(
      passageMomentDays(
        MONDAY_9AM_UTC,
        MONDAY_9AM_UTC + 10 * DAY_MS,
        0,
        MONDAY_9AM_UTC + 8 * DAY_MS,
      ),
    ).toBe(3);
  });

  it("counts from when the passage was added when it was never reset", () => {
    expect(
      passageMomentDays(MONDAY_9AM_UTC, MONDAY_9AM_UTC + 2 * DAY_MS, 0),
    ).toBe(3);
    expect(
      passageMomentDays(
        MONDAY_9AM_UTC,
        MONDAY_9AM_UTC + 2 * DAY_MS,
        0,
        undefined,
      ),
    ).toBe(3);
  });
});
