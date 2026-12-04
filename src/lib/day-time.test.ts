import { describe, expect, it } from "vitest";

import {
  DAY_MS,
  normalizeTimeZone,
  startOfUtcDay,
  startOfZonedDay,
  zonedDateKey,
} from "./day-time";

// A fixed reference "now": 2024-01-10T12:34:56Z (mid-day so day rounding matters).
const NOW = Date.UTC(2024, 0, 10, 12, 34, 56);
const TODAY = Date.UTC(2024, 0, 10);

describe("DAY_MS", () => {
  it("is one 24-hour day in milliseconds", () => {
    expect(DAY_MS).toBe(24 * 60 * 60 * 1000);
  });
});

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
