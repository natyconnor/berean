import {
  validateMemoryReturnSearch,
  type MemoryReturnSearch,
} from "./memory-return";
import { parseRefreshSearch } from "./memory-verse-search";

/** `/memory/$packId/review` and `/practice` search: a passage Refresh opens with `refresh=1`. */
export type MemoryPackSessionSearch = MemoryReturnSearch & { refresh?: true };

export function validateMemoryPackSessionSearch(
  search: Record<string, unknown>,
): MemoryPackSessionSearch {
  return {
    ...validateMemoryReturnSearch(search),
    ...parseRefreshSearch(search),
  };
}
