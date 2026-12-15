import { readStorageItem, writeStorageItem } from "./browser-storage";
import { getViewerTimeZone } from "./viewer-timezone";

const DEVICE_ID_KEY = "berean:server-clock-device-id";

let memoryDeviceId: string | undefined;
let gapMs: number | null = null;

function newDeviceId(): string {
  return crypto.randomUUID();
}

/** Random id created once per browser and kept in localStorage. */
export function getDeviceId(): string {
  const stored = readStorageItem("local", DEVICE_ID_KEY);
  if (stored) {
    memoryDeviceId = stored;
    return stored;
  }
  const id = memoryDeviceId ?? newDeviceId();
  memoryDeviceId = id;
  writeStorageItem("local", DEVICE_ID_KEY, id);
  return id;
}

export function setServerClockGap(gap: number): void {
  gapMs = gap;
}

export function getServerClockGap(): number | null {
  return gapMs;
}

/**
 * Zone, device id, and corrected done time, captured at the moment a save
 * is made so a Convex resend keeps the original arguments.
 */
export function saveStamp(): {
  deviceId: string;
  timeZone?: string;
  doneAt?: number;
} {
  const stamp: { deviceId: string; timeZone?: string; doneAt?: number } = {
    deviceId: getDeviceId(),
  };
  const timeZone = getViewerTimeZone();
  if (timeZone) stamp.timeZone = timeZone;
  if (gapMs !== null) stamp.doneAt = Date.now() + gapMs;
  return stamp;
}

/** Test-only: forget the in-memory id and measured gap. */
export function resetServerClockForTests(): void {
  memoryDeviceId = undefined;
  gapMs = null;
}
