import { useState } from "react";

/**
 * A query's result, or its last one while the next loads.
 *
 * The session clock is a query argument, so a new day or a just-started verse
 * asks for the same passage again and gets `undefined` first. Showing a
 * spinner then would unmount the session and lose what was typed.
 *
 * `key` names what was loaded. A different key never shows the old result.
 */
export function useLastLoaded<T>(
  value: T | undefined,
  key: string,
): T | undefined {
  const [last, setLast] = useState({ key, value });
  if (last.key !== key || (value !== undefined && last.value !== value)) {
    setLast({ key, value });
    return value;
  }
  return last.value;
}
