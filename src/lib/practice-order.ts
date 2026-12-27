import { seededRandom } from "./verse-hint";

export type PracticeOrder = "in-order" | "shuffle";

/**
 * A shuffled copy (Fisher–Yates). The same `seed` always gives the same order,
 * so a session's sequence holds still across re-renders.
 */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const result = [...items];
  const random = seededRandom(seed);
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
