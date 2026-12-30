import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkedNow,
  clearServerClockGap,
  getDeviceId,
  getServerClockGap,
  getServerClockGapGeneration,
  hasServerClockGap,
  resetServerClockForTests,
  saveStamp,
  setServerClockGap,
  subscribeServerClockGap,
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

  it("adds the gap at read time and treats a missing gap as zero", () => {
    const deviceNow = 1_700_000_000_000;
    expect(checkedNow(deviceNow)).toBe(deviceNow);
    expect(hasServerClockGap()).toBe(false);
    setServerClockGap(-86_400_000);
    expect(hasServerClockGap()).toBe(true);
    expect(checkedNow(deviceNow)).toBe(deviceNow - 86_400_000);
  });

  it("notifies subscribers on each change and clears back to the device clock", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeServerClockGap(listener);
    setServerClockGap(10);
    expect(getServerClockGap()).toBe(10);
    expect(getServerClockGapGeneration()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    setServerClockGap(10);
    expect(listener).toHaveBeenCalledTimes(1);

    setServerClockGap(20);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getServerClockGapGeneration()).toBe(1);

    clearServerClockGap();
    expect(getServerClockGap()).toBeNull();
    expect(hasServerClockGap()).toBe(false);
    expect(getServerClockGapGeneration()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(3);
    expect(checkedNow(50)).toBe(50);

    setServerClockGap(5);
    expect(getServerClockGapGeneration()).toBe(2);
    unsubscribe();
    setServerClockGap(6);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
