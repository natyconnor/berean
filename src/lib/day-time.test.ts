import { describe, expect, it } from "vitest";

import {
  normalizeTimeZone,
  startOfUtcDay,
  startOfZonedDay,
  zonedDateKey,
} from "./day-time";

// A fixed reference "now": 2024-01-10T12:34:56Z (mid-day so day rounding matters).
const NOW = Date.UTC(2024, 0, 10, 12, 34, 56);
const TODAY = Date.UTC(2024, 0, 10);

describe("normalizeTimeZone", () => {
  it("keeps valid IANA zones and falls back for junk", () => {
    expect(normalizeTimeZone("America/Los_Angeles")).toBe(
      "America/Los_Angeles",
    );
    expect(normalizeTimeZone("Not/AZone")).toBe("UTC");
    expect(normalizeTimeZone(undefined)).toBe("UTC");
  });
});

describe("startOfUtcDay", () => {
  it("floors a timestamp to midnight UTC", () => {
    expect(startOfUtcDay(NOW)).toBe(TODAY);
    expect(startOfUtcDay(TODAY)).toBe(TODAY);
  });
});

describe("startOfZonedDay / local Pacific evenings", () => {
  // Saturday 2026-07-11 21:15 PDT = Sunday 2026-07-12 04:15 UTC
  const saturdayEveningPdt = Date.parse("2026-07-12T04:15:00.000Z");
  const pacific = "America/Los_Angeles";

  it("keeps Saturday evening Pacific on Saturday, not Sunday UTC", () => {
    expect(zonedDateKey(saturdayEveningPdt, pacific)).toBe("2026-07-11");
    expect(zonedDateKey(saturdayEveningPdt, "UTC")).toBe("2026-07-12");

    const localStart = startOfZonedDay(saturdayEveningPdt, pacific);
    expect(zonedDateKey(localStart, pacific)).toBe("2026-07-11");
    // PDT is UTC-7 → local midnight = 07:00Z
    expect(localStart).toBe(Date.parse("2026-07-11T07:00:00.000Z"));
  });
});

describe("startOfZonedDay / repeated and unusual days", () => {
  it("gives every instant of a day the same start, and each zone its own", () => {
    const morning = Date.parse("2026-07-11T15:00:00.000Z");
    const evening = Date.parse("2026-07-12T04:15:00.000Z");
    const pacificStart = Date.parse("2026-07-11T07:00:00.000Z");
    expect(startOfZonedDay(morning, "America/Los_Angeles")).toBe(pacificStart);
    expect(startOfZonedDay(evening, "America/Los_Angeles")).toBe(pacificStart);
    expect(startOfZonedDay(morning, "UTC")).toBe(
      Date.parse("2026-07-11T00:00:00.000Z"),
    );
  });

  it("finds midnight in zones with 45-minute offsets", () => {
    expect(
      startOfZonedDay(Date.parse("2026-07-11T12:00:00.000Z"), "Asia/Kathmandu"),
    ).toBe(Date.parse("2026-07-10T18:15:00.000Z"));
  });

  it("starts the day at 1 AM where clocks skip midnight", () => {
    // Cairo springs forward from 00:00 to 01:00 on Friday 2026-04-24.
    expect(
      startOfZonedDay(Date.parse("2026-04-24T12:00:00.000Z"), "Africa/Cairo"),
    ).toBe(Date.parse("2026-04-23T22:00:00.000Z"));
  });

  it("stays right after more days than the cache holds", () => {
    const first = Date.UTC(2020, 0, 1);
    for (let day = 0; day < 2_500; day += 1) {
      const start = first + day * 86_400_000;
      expect(startOfZonedDay(start + 1_234, "UTC")).toBe(start);
    }
    expect(startOfZonedDay(first + 1_234, "UTC")).toBe(first);
  });
});
