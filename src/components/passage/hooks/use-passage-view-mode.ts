import { useCallback, useState } from "react";

import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

type PassageViewMode = "compose" | "read";

const READING_MODE_STORAGE_KEY = "bible-notes-passage-view-mode";

function resolveInitialViewMode(): PassageViewMode {
  const saved = readStorageItem("local", READING_MODE_STORAGE_KEY);
  return saved === "compose" || saved === "read" ? saved : "compose";
}

interface UsePassageViewModeOptions {
  focusRange: { startVerse: number; endVerse: number } | null;
  forcedViewMode?: PassageViewMode;
  focusSource?: "search";
}

interface UsePassageViewModeResult {
  effectiveViewMode: PassageViewMode;
  isReadMode: boolean;
  setViewMode: (next: PassageViewMode) => void;
}

export function usePassageViewMode({
  focusRange,
  forcedViewMode,
  focusSource,
}: UsePassageViewModeOptions): UsePassageViewModeResult {
  const [searchModeLock, setSearchModeLock] = useState(
    () => focusSource === "search" && forcedViewMode === "read" && !!focusRange,
  );
  const [viewMode, setViewModeState] = useState<PassageViewMode>(() =>
    focusSource === "search" && forcedViewMode === "read"
      ? "read"
      : resolveInitialViewMode(),
  );

  const setViewMode = useCallback((next: PassageViewMode) => {
    setSearchModeLock(false);
    setViewModeState(next);
    writeStorageItem("local", READING_MODE_STORAGE_KEY, next);
  }, []);

  const hasFocusRange =
    typeof focusRange?.startVerse === "number" &&
    typeof focusRange?.endVerse === "number";
  const isFocusNavigation =
    searchModeLock &&
    focusSource === "search" &&
    forcedViewMode === "read" &&
    hasFocusRange;
  const effectiveViewMode: PassageViewMode = isFocusNavigation
    ? "read"
    : viewMode;

  return {
    effectiveViewMode,
    isReadMode: effectiveViewMode === "read",
    setViewMode,
  };
}
