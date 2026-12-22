/**
 * Search params for `/year-in-review`.
 *
 * - `year`: the calendar year to recap (defaults to the active review year
 *   in season, otherwise the newest Settings-eligible year).
 * - `sample=1`: render the built-in fixture instead of the signed-in data.
 * - `profile`: which fixture to use in sample mode.
 * - `card`: open on this card id (handy for screenshots and links).
 */

export const SAMPLE_PROFILES = ["full", "reduced", "notes", "memory"] as const;
export type SampleProfile = (typeof SAMPLE_PROFILES)[number];

export type YearInReviewSearch = {
  year?: number;
  /** A number, so the router writes `?sample=1` (a string would be quoted). */
  sample?: 1;
  profile?: SampleProfile;
  card?: string;
};

/**
 * Every key is set, `undefined` when the value is bad: the router spreads
 * the raw search under this result, so a key left out would let the raw
 * value (say `year: "abc"`) through to the page.
 */
export function parseYearInReviewSearch(
  search: Record<string, unknown>,
): YearInReviewSearch {
  const year = Number(search.year);
  return {
    year:
      Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : undefined,
    sample:
      search.sample === "1" || search.sample === 1 || search.sample === true
        ? 1
        : undefined,
    profile:
      typeof search.profile === "string" &&
      (SAMPLE_PROFILES as readonly string[]).includes(search.profile)
        ? (search.profile as SampleProfile)
        : undefined,
    card:
      typeof search.card === "string" && /^[a-z]+$/.test(search.card)
        ? search.card
        : undefined,
  };
}

/** Sample mode renders without signing in, so the root shell lets it through. */
export function isYearInReviewSampleLocation(
  pathname: string,
  searchStr: string,
): boolean {
  if (pathname.replace(/\/+$/, "") !== "/year-in-review") return false;
  const sample = new URLSearchParams(searchStr).get("sample");
  // Also accept the JSON-quoted form a string value would get.
  return sample === "1" || sample === '"1"';
}
