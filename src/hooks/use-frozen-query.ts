import { useState, useSyncExternalStore } from "react";
import { useQuery } from "convex-helpers/react/cache";
import type { OptionalRestArgsOrSkip } from "convex/react";
import type { FunctionReference, FunctionReturnType } from "convex/server";

import {
  getFrozenQueryClockReset,
  subscribeFrozenQueryClockReset,
} from "./use-live-now";

/**
 * Subscribe until the first result, then skip.
 *
 * Convex `await mutation()` does not resolve until every subscribed query that
 * read a written document has re-run. Session pages snapshot their queue at
 * mount; keeping those queries live would make Saving... grow with library
 * size. After the first value, this unsubscribes.
 *
 * Pass a new `resetKey` (and distinct query args, e.g. `generation`) to
 * subscribe again — Review's "Keep reviewing" uses that to load the next
 * due-queue page without reusing a stale skipped result.
 *
 * The first server-clock gap also re-subscribes once when the checked clock
 * lands on a different local day or 6-hour lock state than the frozen `now`.
 * Later reconnect refreshes do not.
 */
export function useFrozenQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: OptionalRestArgsOrSkip<Query>[0],
  resetKey = 0,
): FunctionReturnType<Query> | undefined {
  const clockReset = useSyncExternalStore(
    subscribeFrozenQueryClockReset,
    getFrozenQueryClockReset,
    getFrozenQueryClockReset,
  );
  const [frozen, setFrozen] = useState<{
    resetKey: number;
    clockReset: number;
    value: FunctionReturnType<Query>;
  } | null>(null);

  const isFrozen =
    frozen !== null &&
    frozen.resetKey === resetKey &&
    frozen.clockReset === clockReset;
  const live = useQuery(
    query,
    args === "skip" || isFrozen ? ("skip" as const) : args,
  );

  if (!isFrozen && args !== "skip" && live !== undefined) {
    setFrozen({ resetKey, clockReset, value: live });
  }

  if (args === "skip") return undefined;
  if (isFrozen) return frozen.value;
  return live;
}
