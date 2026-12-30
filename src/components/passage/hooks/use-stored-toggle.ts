import { useCallback, useState } from "react";

import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

/** An on/off choice kept on this device under `storageKey`. Starts off. */
export function useStoredToggle(
  storageKey: string,
): [isOn: boolean, toggle: () => void] {
  const [isOn, setIsOn] = useState(
    () => readStorageItem("local", storageKey) === "true",
  );
  const toggle = useCallback(() => {
    setIsOn((prev) => {
      writeStorageItem("local", storageKey, String(!prev));
      return !prev;
    });
  }, [storageKey]);
  return [isOn, toggle];
}
