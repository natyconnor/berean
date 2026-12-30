/**
 * The Recite card's check, done in the browser only: which words of the
 * verse the person typed, in order (a longest common subsequence over
 * words, ignoring case and punctuation).
 */

/** The words in one space-separated piece: "person—though" holds two. */
const wordsIn = (piece: string): string[] =>
  piece
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/[-–—]/)
    .map((w) => w.replace(/[^a-z']/g, ""))
    .filter(Boolean);

/** Indexes in `target` whose every word was typed. */
export function reciteHits(
  target: readonly string[],
  typed: readonly string[],
): Set<number> {
  const pieces = target.map(wordsIn);
  const typedWords = matchedWords(pieces.flat(), typed.flatMap(wordsIn));
  const hits = new Set<number>();
  let next = 0;
  pieces.forEach((words, i) => {
    if (words.every((_, k) => typedWords.has(next + k))) hits.add(i);
    next += words.length;
  });
  return hits;
}

/** Indexes in `T` of its longest common subsequence with `U`. */
function matchedWords(T: readonly string[], U: readonly string[]): Set<number> {
  const L = Array.from({ length: T.length + 1 }, () =>
    new Array<number>(U.length + 1).fill(0),
  );
  for (let i = T.length - 1; i >= 0; i--) {
    const row = L[i];
    const below = L[i + 1];
    if (!row || !below) continue;
    for (let j = U.length - 1; j >= 0; j--) {
      row[j] =
        T[i] === U[j]
          ? (below[j + 1] ?? 0) + 1
          : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const hit = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < T.length && j < U.length) {
    if (T[i] === U[j]) {
      hit.add(i);
      i++;
      j++;
    } else if ((L[i + 1]?.[j] ?? 0) >= (L[i]?.[j + 1] ?? 0)) i++;
    else j++;
  }
  return hit;
}

/** "And we know that…" → "A w k t…": the first letter of each word. */
export function firstLetters(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => w.replace(/[A-Za-z’']+/, (m) => m[0] ?? ""))
    .join(" ");
}
