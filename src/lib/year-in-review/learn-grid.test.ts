import { describe, expect, it } from "vitest";
import {
  buildLearnGrid,
  learnGridUsedWidth,
  learnMilestones,
  learnSquareMetrics,
} from "./learn-grid";

function at(grid: ReturnType<typeof buildLearnGrid>, day: number) {
  const sq = grid.squares[day - 1];
  if (!sq) throw new Error(`missing day ${day}`);
  return sq;
}

describe("learnMilestones", () => {
  it("lights Day 1 when the rounded average is 0", () => {
    expect(learnMilestones(0, null)).toEqual({ m: 1, s: null, n: 1 });
    expect(learnMilestones(0, 0)).toEqual({ m: 1, s: 1, n: 1 });
  });

  it("caps a span past a year at 28×14 = 392", () => {
    expect(learnMilestones(400, null)).toEqual({ m: 392, s: null, n: 392 });
    expect(learnMilestones(10, 400)).toEqual({ m: 10, s: 392, n: 392 });
  });
});

describe("buildLearnGrid", () => {
  it("paints 2 days blue and 86 days through Mastered on a 14×7 week grid", () => {
    const grid = buildLearnGrid(2, 86);
    expect(grid).toMatchObject({
      cols: 14,
      rows: 7,
      m: 2,
      s: 86,
      n: 86,
      blueCount: 2,
      greenCount: 84,
    });
    expect(grid.squares).toHaveLength(98);
    expect(at(grid, 1)).toMatchObject({ fill: "memo", ring: null });
    expect(at(grid, 2)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(at(grid, 3)).toMatchObject({ fill: "mast", ring: null });
    expect(at(grid, 86)).toMatchObject({ fill: "mast", ring: "mast" });
    expect(at(grid, 87)).toMatchObject({ fill: "unlit", ring: null });
    expect(at(grid, 98)).toMatchObject({ fill: "unlit", ring: null });
    expect(grid.gutter).toEqual([null, null, 29, null, 57, null, 85]);
  });

  it("shows only blue squares when nothing reached Mastered", () => {
    const grid = buildLearnGrid(12, null);
    expect(grid).toMatchObject({
      cols: 7,
      rows: 4,
      s: null,
      blueCount: 12,
      greenCount: 0,
    });
    expect(grid.squares).toHaveLength(28);
    expect(at(grid, 12)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(at(grid, 13)).toMatchObject({ fill: "unlit", ring: null });
    expect(grid.squares.some((sq) => sq.fill === "mast")).toBe(false);
    expect(
      grid.squares.some((sq) => sq.ring === "mast" || sq.ring === "both"),
    ).toBe(false);
    expect(grid.gutter).toEqual([null, null, 15, null]);
  });

  it("lights Day 1 for a 0-day Memorized average", () => {
    const grid = buildLearnGrid(0, null);
    expect(grid).toMatchObject({ cols: 7, rows: 4, m: 1, n: 1 });
    expect(grid.squares).toHaveLength(28);
    expect(at(grid, 1)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(at(grid, 2)).toMatchObject({ fill: "unlit", ring: null });
  });

  it("double-rings Day 1 when both averages are 0", () => {
    const grid = buildLearnGrid(0, 0);
    expect(at(grid, 1)).toMatchObject({ fill: "memo", ring: "both" });
    expect(grid.squares.filter((sq) => sq.fill === "mast")).toHaveLength(0);
  });

  it("keeps equal non-zero averages blue with a double ring on that day", () => {
    const grid = buildLearnGrid(5, 5);
    expect(grid).toMatchObject({ m: 5, s: 5, blueCount: 5, greenCount: 0 });
    expect(at(grid, 5)).toMatchObject({ fill: "memo", ring: "both" });
    expect(at(grid, 4)).toMatchObject({ fill: "memo", ring: null });
    expect(at(grid, 6)).toMatchObject({ fill: "unlit", ring: null });
    expect(grid.squares.some((sq) => sq.fill === "mast")).toBe(false);
  });

  it("keeps blue through Memorized when Mastered lands earlier, with a green outer ring on S", () => {
    const grid = buildLearnGrid(10, 4);
    expect(grid).toMatchObject({ m: 10, s: 4, blueCount: 10, greenCount: 0 });
    expect(at(grid, 4)).toMatchObject({ fill: "memo", ring: "mast" });
    expect(at(grid, 10)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(grid.squares.some((sq) => sq.fill === "mast")).toBe(false);
  });

  it("uses 28 columns and 11 rows for a 300-day span", () => {
    const grid = buildLearnGrid(40, 300);
    expect(grid).toMatchObject({
      cols: 28,
      rows: 11,
      n: 300,
      blueCount: 40,
      greenCount: 260,
    });
    expect(grid.squares).toHaveLength(308);
    expect(at(grid, 40)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(at(grid, 41)).toMatchObject({ fill: "mast", ring: null });
    expect(at(grid, 300)).toMatchObject({ fill: "mast", ring: "mast" });
    expect(at(grid, 301)).toMatchObject({ fill: "unlit", ring: null });
    expect(grid.gutter[2]).toBe(57);
    expect(grid.gutter[10]).toBe(281);
  });

  it("caps a span past 366 at 28×14 with the last square ringed", () => {
    const grid = buildLearnGrid(10, 400);
    expect(grid).toMatchObject({ cols: 28, rows: 14, n: 392, m: 10, s: 392 });
    expect(grid.squares).toHaveLength(392);
    expect(at(grid, 10)).toMatchObject({ fill: "memo", ring: "memo" });
    expect(at(grid, 11)).toMatchObject({ fill: "mast", ring: null });
    expect(at(grid, 392)).toMatchObject({ fill: "mast", ring: "mast" });
  });

  it("picks week-column counts from the span table", () => {
    expect(buildLearnGrid(1, null)).toMatchObject({ cols: 7, rows: 4 });
    expect(buildLearnGrid(28, null)).toMatchObject({ cols: 7, rows: 4 });
    expect(buildLearnGrid(29, null)).toMatchObject({ cols: 7, rows: 5 });
    expect(buildLearnGrid(84, null)).toMatchObject({ cols: 7, rows: 12 });
    expect(buildLearnGrid(85, null)).toMatchObject({ cols: 14, rows: 7 });
    expect(buildLearnGrid(168, null)).toMatchObject({ cols: 14, rows: 12 });
    expect(buildLearnGrid(169, null)).toMatchObject({ cols: 21, rows: 9 });
    expect(buildLearnGrid(252, null)).toMatchObject({ cols: 21, rows: 12 });
    expect(buildLearnGrid(253, null)).toMatchObject({ cols: 28, rows: 10 });
    expect(buildLearnGrid(366, null)).toMatchObject({ cols: 28, rows: 14 });
  });
});

describe("learnSquareMetrics", () => {
  it("caps squares at 44px on a short span in a large vis", () => {
    const m = learnSquareMetrics(7, 4, 600, 400);
    expect(m.size).toBe(44);
    expect(m.gap).toBeCloseTo(44 * 0.18);
    expect(m.ringGap).toBe(2);
    expect(m.ring).toBe(3.5);
  });

  it("uses a 1px gap and 1.5px ring when squares drop under 12px", () => {
    const m = learnSquareMetrics(28, 14, 300, 280);
    expect(m.size).toBeLessThan(12);
    expect(m.gap).toBe(1);
    expect(m.ringGap).toBe(1);
    expect(m.ring).toBe(1.5);
  });

  it("fits 14-col and 28-col grids inside phone-to-desktop vis widths", () => {
    const cases: [cols: number, rows: number, visW: number][] = [
      [14, 7, 260],
      [14, 7, 280],
      [14, 7, 310],
      [14, 7, 342],
      [14, 7, 400],
      [14, 7, 520],
      [14, 7, 700],
      [28, 11, 260],
      [28, 11, 280],
      [28, 11, 310],
      [28, 14, 342],
      [28, 11, 520],
      [28, 11, 700],
    ];
    for (const [cols, rows, visW] of cases) {
      const m = learnSquareMetrics(cols, rows, visW, 600);
      expect(
        learnGridUsedWidth(m, cols),
        `${cols}×${rows} in ${visW}px`,
      ).toBeLessThanOrEqual(visW);
    }
  });
});
