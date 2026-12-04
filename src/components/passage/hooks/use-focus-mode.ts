import { useCallback, useState } from "react";

import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

const FOCUS_MODE_STORAGE_KEY = "bible-notes-focus-mode";

function resolveInitialFocusMode(): boolean {
  return readStorageItem("local", FOCUS_MODE_STORAGE_KEY) === "true";
}

interface UseFocusModeResult {
  isFocusMode: boolean;
  toggleFocusMode: () => void;
}

export function useFocusMode(): UseFocusModeResult {
  const [isFocusMode, setIsFocusMode] = useState(resolveInitialFocusMode);

  const toggleFocusMode = useCallback(() => {
    setIsFocusMode((prev) => {
      const next = !prev;
      writeStorageItem("local", FOCUS_MODE_STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  return { isFocusMode, toggleFocusMode };
}
