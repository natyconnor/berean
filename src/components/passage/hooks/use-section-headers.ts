import { useCallback, useState } from "react";

import { readStorageItem, writeStorageItem } from "@/lib/browser-storage";

const SECTION_HEADERS_STORAGE_KEY = "bible-section-headers";

function resolveInitialSectionHeaders(): boolean {
  return readStorageItem("local", SECTION_HEADERS_STORAGE_KEY) === "true";
}

interface UseSectionHeadersResult {
  showSectionHeaders: boolean;
  toggleSectionHeaders: () => void;
}

export function useSectionHeaders(): UseSectionHeadersResult {
  const [showSectionHeaders, setShowSectionHeaders] = useState(
    resolveInitialSectionHeaders,
  );

  const toggleSectionHeaders = useCallback(() => {
    setShowSectionHeaders((prev) => {
      const next = !prev;
      writeStorageItem("local", SECTION_HEADERS_STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  return { showSectionHeaders, toggleSectionHeaders };
}
