import { useSyncExternalStore } from "react";
import {
  debugFlagEnabled,
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "@/lib/browser-storage";

/**
 * Feature flags for hiding in-progress surfaces.
 *
 * Every flag can be turned on at build time: `VITE_FEATURE_STUDY=true` or
 * `VITE_FEATURE_YEAR_IN_REVIEW=true` in `.env.local`. Flags listed in
 * `LAB_FLAGS` can also be turned on per browser from Settings → Labs. Labs
 * is hidden until someone opens any page with `?labs=1` (it then stays
 * visible in that browser), so only people who know about it find it.
 */
const ENV_FLAGS = {
  study:
    import.meta.env.VITE_FEATURE_STUDY === "true" ||
    import.meta.env.VITE_FEATURE_STUDY === "1",
  yearInReview:
    import.meta.env.VITE_FEATURE_YEAR_IN_REVIEW === "true" ||
    import.meta.env.VITE_FEATURE_YEAR_IN_REVIEW === "1",
} as const;

export type FeatureFlag = keyof typeof ENV_FLAGS;

export type LabFlag = {
  flag: FeatureFlag;
  name: string;
  description: string;
};

/** Flags that can be switched on from Settings → Labs. */
export const LAB_FLAGS: readonly LabFlag[] = [
  {
    flag: "yearInReview",
    name: "Year in review",
    description:
      "A look back at this year’s notes, highlights and Memory practice.",
  },
];

const LABS_KEY = "berean:labs";
const labKey = (flag: FeatureFlag) => `berean:labs:${flag}`;
const isLabFlag = (flag: FeatureFlag) => LAB_FLAGS.some((l) => l.flag === flag);

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab toggling a flag.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Whether the flag is on at build time (not counting Labs). */
export function isFeatureBuiltIn(flag: FeatureFlag): boolean {
  return ENV_FLAGS[flag];
}

export function isFeatureEnabled(flag: FeatureFlag): boolean {
  if (ENV_FLAGS[flag]) return true;
  return isLabFlag(flag) && readStorageItem("local", labKey(flag)) === "1";
}

/** Turns a Labs flag on or off in this browser. */
export function setLabFlag(flag: FeatureFlag, on: boolean): void {
  if (on) writeStorageItem("local", labKey(flag), "1");
  else removeStorageItem("local", labKey(flag));
  emit();
}

/** `isFeatureEnabled`, re-rendering when a Labs toggle changes. */
export function useFeatureFlag(flag: FeatureFlag): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isFeatureEnabled(flag),
    () => ENV_FLAGS[flag],
  );
}

/**
 * Whether Settings shows Labs: after a visit with `?labs=1`, or while any
 * Labs flag is on (so it can always be turned back off).
 */
export function labsVisible(): boolean {
  return debugFlagEnabled("labs", LABS_KEY) || anyLabOn();
}

/** Whether any Labs flag is switched on in this browser. */
export function anyLabOn(): boolean {
  return LAB_FLAGS.some(
    (l) => readStorageItem("local", labKey(l.flag)) === "1",
  );
}

export function useAnyLabOn(): boolean {
  return useSyncExternalStore(subscribe, anyLabOn, () => false);
}

/** Hides Labs again (flags that are on keep it visible). */
export function hideLabs(): void {
  removeStorageItem("local", LABS_KEY);
  emit();
}

export function useLabsVisible(): boolean {
  return useSyncExternalStore(subscribe, labsVisible, () => false);
}
