/** Day-square calendar for the Average time to learn a verse card. */

export const STRENGTH_EXIT_MS = 380;

export type LearnFill = "memo" | "mast" | "unlit";
export type LearnRing = "memo" | "mast" | "both";

export type LearnSquare = {
  day: number;
  row: number;
  col: number;
  fill: LearnFill;
  ring: LearnRing | null;
};

export type LearnGrid = {
  cols: number;
  rows: number;
  m: number;
  s: number | null;
  n: number;
  squares: LearnSquare[];
  gutter: (number | null)[];
  blueCount: number;
  greenCount: number;
};

export type LearnSquareMetrics = {
  size: number;
  gap: number;
  ringGap: number;
  ring: number;
  gutter: number;
  gutterGap: number;
  ringSpread: number;
};

export type LearnSquareMotion = {
  appearMs: number;
  lightMs: number;
  ringMs: number;
  exitMs: number;
};

export const LEARN_GUTTER_PX = 28;
export const LEARN_GUTTER_GAP_PX = 6;
export const LEARN_LABEL_H_PX = 30;
export const LEARN_MAX_SQUARE_PX = 44;
const GAP_RATIO = 0.18;

/** Memorized/Mastered day numbers on the grid, with 0 lighting Day 1. */
export function learnMilestones(
  memorizedDays: number,
  masteredDays: number | null,
): { m: number; s: number | null; n: number } {
  const m = Math.max(memorizedDays, 1);
  const s = masteredDays != null ? Math.max(masteredDays, 1) : null;
  const raw = s != null ? Math.max(m, s) : m;
  const n = raw > 366 ? 392 : raw;
  return {
    m: Math.min(m, n),
    s: s != null ? Math.min(s, n) : null,
    n,
  };
}

function learnGridShape(n: number): { cols: number; rows: number } {
  if (n <= 28) return { cols: 7, rows: 4 };
  if (n <= 84) return { cols: 7, rows: Math.ceil(n / 7) };
  if (n <= 168) return { cols: 14, rows: Math.ceil(n / 14) };
  if (n <= 252) return { cols: 21, rows: Math.ceil(n / 21) };
  return { cols: 28, rows: Math.min(14, Math.ceil(n / 28)) };
}

function squareFill(day: number, m: number, s: number | null): LearnFill {
  if (day <= m) return "memo";
  if (s != null && s > m && day <= s) return "mast";
  return "unlit";
}

function squareRing(
  day: number,
  m: number,
  s: number | null,
): LearnRing | null {
  if (s != null && s === m) return day === m ? "both" : null;
  if (day === m) return "memo";
  if (s != null && day === s) return "mast";
  return null;
}

/** Week-row calendar of day squares for the given rounded averages. */
export function buildLearnGrid(
  memorizedDays: number,
  masteredDays: number | null,
): LearnGrid {
  const { m, s, n } = learnMilestones(memorizedDays, masteredDays);
  const { cols, rows } = learnGridShape(n);
  const squares: LearnSquare[] = [];
  for (let i = 0; i < cols * rows; i++) {
    const day = i + 1;
    squares.push({
      day,
      row: Math.floor(i / cols),
      col: i % cols,
      fill: squareFill(day, m, s),
      ring: squareRing(day, m, s),
    });
  }
  const gutter = Array.from({ length: rows }, (_, row) =>
    row >= 2 && row % 2 === 0 ? 1 + row * cols : null,
  );
  const blueCount = m;
  const greenCount = s != null && s > m ? s - m : 0;
  return { cols, rows, m, s, n, squares, gutter, blueCount, greenCount };
}

function ringParts(small: boolean): {
  ringGap: number;
  ring: number;
  ringSpread: number;
} {
  const ringGap = small ? 1 : 2;
  const ring = small ? 1.5 : 3.5;
  return { ringGap, ring, ringSpread: 2 * (ringGap + ring) };
}

/** Gutter + gap + columns + column gaps + outer ring, in CSS pixels. */
export function learnGridUsedWidth(
  m: LearnSquareMetrics,
  cols: number,
): number {
  return (
    m.gutter + m.gutterGap + cols * m.size + (cols - 1) * m.gap + m.ringSpread
  );
}

function floorSize(size: number): number {
  return Math.max(1, Math.floor(size * 100) / 100);
}

function fitMetrics(
  cols: number,
  rows: number,
  visW: number,
  visH: number,
  small: boolean,
): LearnSquareMetrics {
  const { ringGap, ring, ringSpread } = ringParts(small);
  const availW = Math.max(
    0,
    visW - LEARN_GUTTER_PX - LEARN_GUTTER_GAP_PX - ringSpread,
  );
  const availH = Math.max(0, visH - LEARN_LABEL_H_PX - ringSpread);
  let size: number;
  if (small) {
    size = Math.min(
      11.99,
      cols > 0 ? (availW - (cols - 1)) / cols : 1,
      rows > 0 ? (availH - (rows - 1)) / rows : 1,
    );
  } else {
    size = Math.min(
      LEARN_MAX_SQUARE_PX,
      availW / (cols + GAP_RATIO * Math.max(0, cols - 1)),
      availH / (rows + GAP_RATIO * Math.max(0, rows - 1)),
    );
  }
  size = floorSize(size);
  let gap = small ? 1 : size * GAP_RATIO;
  let m: LearnSquareMetrics = {
    size,
    gap,
    ringGap,
    ring,
    gutter: LEARN_GUTTER_PX,
    gutterGap: LEARN_GUTTER_GAP_PX,
    ringSpread,
  };
  while (size > 1 && learnGridUsedWidth(m, cols) > visW + 1e-9) {
    size = floorSize(size - 0.01);
    gap = small ? 1 : size * GAP_RATIO;
    m = { ...m, size, gap };
  }
  return m;
}

/** Largest square that fits the vis box, capped at 44px. */
export function learnSquareMetrics(
  cols: number,
  rows: number,
  visW: number,
  visH: number,
): LearnSquareMetrics {
  const normal = fitMetrics(cols, rows, visW, visH, false);
  if (normal.size >= 12) return normal;
  return fitMetrics(cols, rows, visW, visH, true);
}

/** Enter/exit delays for each square, in milliseconds. */
export function learnGridMotion(grid: LearnGrid): LearnSquareMotion[] {
  const { cols, rows, m, s, squares, blueCount, greenCount } = grid;
  const maxDiag = Math.max(1, rows - 1 + cols - 1);
  const blueStep = Math.min(60, 500 / Math.max(1, blueCount));
  const greenStep = greenCount > 0 ? Math.min(60, 600 / greenCount) : 0;
  const greenStart = 300 + blueCount * blueStep;
  const lastLit = greenCount > 0 && s != null ? s : m;
  const exitStep = Math.min(40, 140 / Math.max(1, lastLit));
  return squares.map((sq) => {
    const appearMs = ((sq.row + sq.col) / maxDiag) * 250;
    let lightMs = 0;
    if (sq.fill === "memo") lightMs = 300 + (sq.day - 1) * blueStep;
    else if (sq.fill === "mast") {
      lightMs = greenStart + (sq.day - m - 1) * greenStep;
    }
    return {
      appearMs,
      lightMs,
      ringMs: sq.ring ? lightMs + 150 : 0,
      exitMs: sq.fill === "unlit" ? 260 : (lastLit - sq.day) * exitStep,
    };
  });
}
