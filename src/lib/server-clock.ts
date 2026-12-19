import { readStorageItem, writeStorageItem } from "./browser-storage";
import { getViewerTimeZone } from "./viewer-timezone";

const DEVICE_ID_KEY = "berean:server-clock-device-id";

let memoryDeviceId: string | undefined;
let gapMs: number | null = null;
/** Increments only when the gap goes from empty to a measured value. */
let gapGeneration = 0;
const gapListeners = new Set<() => void>();

function newDeviceId(): string {
  return crypto.randomUUID();
}

function notifyServerClockGap(): void {
  for (const listener of gapListeners) listener();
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
  const first = gapMs === null;
  if (!first && gapMs === gap) return;
  gapMs = gap;
  if (first) gapGeneration += 1;
  notifyServerClockGap();
}

/** Drop the measured gap so signed-out screens follow the device clock. */
export function clearServerClockGap(): void {
  if (gapMs === null) return;
  gapMs = null;
  notifyServerClockGap();
}

export function getServerClockGap(): number | null {
  return gapMs;
}

export function hasServerClockGap(): boolean {
  return gapMs !== null;
}

/**
 * How many times a gap has arrived this JS session. Later reconnect
 * refreshes keep the same generation; sign-out then sign-in starts a new one.
 */
export function getServerClockGapGeneration(): number {
  return gapGeneration;
}

export function subscribeServerClockGap(onStoreChange: () => void): () => void {
  gapListeners.add(onStoreChange);
  return () => {
    gapListeners.delete(onStoreChange);
  };
}

/** Device time plus the measured gap, or the device time before the first check-in. */
export function checkedNow(deviceNow = Date.now()): number {
  return deviceNow + (gapMs ?? 0);
}

/**
 * Zone, device id, and corrected done time. Pass the device time captured
 * when the try finished so a retry or deferred flush keeps that moment.
 */
export function saveStamp(doneAtDevice?: number): {
  deviceId: string;
  timeZone?: string;
  doneAt?: number;
} {
  const stamp: { deviceId: string; timeZone?: string; doneAt?: number } = {
    deviceId: getDeviceId(),
  };
  const timeZone = getViewerTimeZone();
  if (timeZone) stamp.timeZone = timeZone;
  if (gapMs !== null) stamp.doneAt = (doneAtDevice ?? Date.now()) + gapMs;
  return stamp;
}

/** Test-only: forget the in-memory id and measured gap. */
export function resetServerClockForTests(): void {
  memoryDeviceId = undefined;
  gapMs = null;
  gapGeneration = 0;
  gapListeners.clear();
}
