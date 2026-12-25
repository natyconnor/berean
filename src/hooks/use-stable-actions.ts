import { useLayoutEffect, useRef, useState } from "react";

/**
 * One object of callbacks that stays the same object for the life of the
 * component, so a `memo` child that takes it is never re-rendered by it.
 *
 * Each action calls the callback from the latest render, even when the child
 * holds the object from an earlier one. That includes calls made later, after
 * an `await` or a timeout. Actions are for events and effects: don't call one
 * while rendering. The set of names is fixed by the first render.
 */
export function useStableActions<
  T extends Record<keyof T, (...args: never[]) => unknown>,
>(latest: T): T {
  const latestRef = useRef(latest);
  useLayoutEffect(() => {
    latestRef.current = latest;
  }, [latest]);

  const [actions] = useState(() => {
    const stable = {} as T;
    for (const name of Object.keys(latest) as (keyof T)[]) {
      stable[name] = ((...args: never[]) =>
        latestRef.current[name](...args)) as T[keyof T];
    }
    return stable;
  });
  return actions;
}
