import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDeviceId,
  resetServerClockForTests,
  saveStamp,
  setServerClockGap,
} from "./server-clock";

const TZ = "America/Los_Angeles";

vi.mock("./viewer-timezone", () => ({
  getViewerTimeZone: () => TZ,
}));

describe("server-clock", () => {
  beforeEach(() => {
    localStorage.clear();
    resetServerClockForTests();
  });
  afterEach(() => {
    resetServerClockForTests();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("creates a device id once and keeps it in localStorage", () => {
    const first = getDeviceId();
    const second = getDeviceId();
    expect(first).toEqual(second);
    expect(localStorage.getItem("berean:server-clock-device-id")).toBe(first);
  });

  it("omits doneAt until a gap has been measured", () => {
    const stamp = saveStamp();
    expect(stamp.deviceId).toBe(getDeviceId());
    expect(stamp.timeZone).toBe(TZ);
    expect(stamp.doneAt).toBeUndefined();
  });

  it("corrects a wrong device clock with the measured gap", () => {
    const serverNow = 1_700_000_000_000;
    const deviceNow = serverNow + 86_400_000;
    vi.spyOn(Date, "now").mockReturnValue(deviceNow);
    setServerClockGap(serverNow - deviceNow);
    expect(saveStamp().doneAt).toBe(serverNow);
  });

  it("uses the captured finish time, not Date.now, for doneAt", () => {
    const finishedAt = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(finishedAt + 60_000);
    setServerClockGap(100);
    expect(saveStamp(finishedAt).doneAt).toBe(finishedAt + 100);
  });
});
