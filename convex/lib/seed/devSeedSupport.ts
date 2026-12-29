import { ConvexError } from "convex/values";

/**
 * Convex env var that turns the sample data tools on for one deployment.
 * `scripts/vercel-build.sh` sets it on every preview. Never set it on
 * production: the seeds replace the caller's own data.
 */
export const SAMPLE_DATA_FLAG = "BEREAN_ALLOW_PREVIEW_SEED";

/**
 * Every seed mutation calls this first. It fails closed: Convex functions
 * can't tell which deployment they run on, so an unset flag means no.
 */
export function assertSampleDataAllowed(): void {
  const flag = process.env[SAMPLE_DATA_FLAG];
  if (flag === "1" || flag === "true") return;
  throw new ConvexError(
    `Sample data is off on this deployment. To turn it on for dev, run: pnpm exec convex env set ${SAMPLE_DATA_FLAG} 1`,
  );
}

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function pickOne<T>(rng: () => number, items: T[]): T {
  return items[randomInt(rng, 0, items.length - 1)];
}

export function sampleWithoutReplacement<T>(
  rng: () => number,
  items: T[],
  count: number,
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, 0, i);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function chapterKey(chapter: { book: string; chapter: number }): string {
  return `${chapter.book}:${chapter.chapter}`;
}

const DEV_MAX_NOTES_PER_VERSE = 8;
const DEV_MIN_ANCHOR_VERSES = 4;
const DEV_MAX_ANCHOR_VERSES = 8;

export function buildVerseAnchorsForChapter(noteCount: number): number[] {
  const minAnchorsNeeded = Math.ceil(noteCount / DEV_MAX_NOTES_PER_VERSE);
  const anchorCount = Math.min(
    DEV_MAX_ANCHOR_VERSES,
    Math.max(DEV_MIN_ANCHOR_VERSES, minAnchorsNeeded),
  );
  return Array.from({ length: anchorCount }, (_, index) => index + 1);
}

export function pickBalancedVerseAnchor(
  rng: () => number,
  anchors: number[],
  verseUsage: Map<number, number>,
): number {
  const minUsage = Math.min(
    ...anchors.map((anchor) => verseUsage.get(anchor) ?? 0),
  );

  const leastUsedAnchors = anchors.filter(
    (anchor) => (verseUsage.get(anchor) ?? 0) === minUsage,
  );
  return pickOne(rng, leastUsedAnchors);
}
