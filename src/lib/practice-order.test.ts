import { describe, expect, it } from "vitest";

import { seededShuffle } from "./practice-order";

describe("seededShuffle", () => {
  const items = ["a", "b", "c", "d", "e"];

  it("does not mutate the input array", () => {
    const original = [...items];
    seededShuffle(items, 42);
    expect(items).toEqual(original);
  });

  it("is a permutation of the input", () => {
    const result = seededShuffle(items, 7);
    expect([...result].sort()).toEqual([...items].sort());
  });

  it("produces the same order for the same seed (determinism)", () => {
    expect(seededShuffle(items, 123)).toEqual(seededShuffle(items, 123));
  });

  it("produces a different order for a different seed", () => {
    expect(seededShuffle(items, 1)).not.toEqual(seededShuffle(items, 999));
  });

  it("handles empty and single-item lists", () => {
    expect(seededShuffle([], 5)).toEqual([]);
    expect(seededShuffle(["only"], 5)).toEqual(["only"]);
  });
});
