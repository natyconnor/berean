import type { CSSProperties } from "react";

/** Focus mode fades and blurs a row by how far it is from the open one. */
export function focusDimStyle(
  distance: number | null,
): CSSProperties | undefined {
  if (distance === null) return undefined;
  if (distance === 0) return { opacity: 1, filter: "none" };
  if (distance === 1) return { opacity: 0.55, filter: "blur(0.4px)" };
  if (distance === 2) return { opacity: 0.3, filter: "blur(0.8px)" };
  return { opacity: 0.12, filter: "blur(1.2px)" };
}
