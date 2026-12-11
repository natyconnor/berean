import { useCallback, useEffect, useLayoutEffect, useState } from "react";

import { createFreshPressGate } from "./fresh-press-gate";

function pointerIdOf(event: MouseEvent): number | undefined {
  if ("pointerId" in event && typeof event.pointerId === "number") {
    return event.pointerId;
  }
  return undefined;
}

/**
 * Window-capture tracking for {@link createFreshPressGate}, so the check's
 * Enter is already held when `active` (the result) flips on.
 */
export function useFreshPressActivation(active: boolean): {
  allowClick: (event: MouseEvent) => boolean;
  shouldSwallowKey: (event: KeyboardEvent) => boolean;
} {
  const [gate] = useState(createFreshPressGate);

  useLayoutEffect(() => {
    gate.setActive(active);
  }, [active, gate]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      gate.onKeyDown(event);
      if (gate.shouldSwallowKey(event)) event.preventDefault();
    }
    function onKeyUp(event: KeyboardEvent) {
      // Swallow leftover Space before onKeyUp drops it from blockedKeys, so
      // Chromium/Safari do not native-click the focused result button.
      if (gate.shouldSwallowKey(event)) event.preventDefault();
      gate.onKeyUp(event);
    }
    function onPointerDown(event: PointerEvent) {
      gate.onPointerDown(event);
    }
    function onPointerUp(event: PointerEvent) {
      gate.onPointerUp(event);
    }
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
    };
  }, [gate]);

  const shouldSwallowKey = useCallback(
    (event: KeyboardEvent) => gate.shouldSwallowKey(event),
    [gate],
  );
  const allowClick = useCallback(
    (event: MouseEvent) =>
      gate.allowClick({
        detail: event.detail,
        pointerId: pointerIdOf(event),
      }),
    [gate],
  );

  return { allowClick, shouldSwallowKey };
}
