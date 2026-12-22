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
};

export type LearnSquareMotion = {
  appearMs: number;
  lightMs: number;
  ringMs: number;
  exitMs: number;
};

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

const GUTTER_PX = 28;
const LABEL_H_PX = 30;
const MAX_SQUARE_PX = 44;

/** Largest square that fits the vis box, capped at 44px. */
export function learnSquareMetrics(
  cols: number,
  rows: number,
  visW: number,
  visH: number,
): LearnSquareMetrics {
  const gutter = GUTTER_PX;
  const availW = Math.max(0, visW - gutter);
  const availH = Math.max(0, visH - LABEL_H_PX);
  if (availW <= 0 || availH <= 0) {
    return { size: 12, gap: 2.16, ringGap: 2, ring: 3.5, gutter };
  }
  const size18 = Math.min(
    MAX_SQUARE_PX,
    availW / (cols + 0.18 * (cols - 1)),
    availH / (rows + 0.18 * (rows - 1)),
  );
  if (size18 >= 12) {
    return { size: size18, gap: size18 * 0.18, ringGap: 2, ring: 3.5, gutter };
  }
  const size1 = Math.min(
    11.999,
    (availW - (cols - 1)) / cols,
    (availH - (rows - 1)) / rows,
  );
  return {
    size: Math.max(1, size1),
    gap: 1,
    ringGap: 1,
    ring: 1.5,
    gutter,
  };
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
