/**
 * Search params for `/year-in-review`.
 *
 * - `year`: the calendar year to recap (defaults to the current year).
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

export function parseYearInReviewSearch(
  search: Record<string, unknown>,
): YearInReviewSearch {
  const out: YearInReviewSearch = {};
  const year = Number(search.year);
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) out.year = year;
  if (search.sample === "1" || search.sample === 1 || search.sample === true) {
    out.sample = 1;
  }
  if (
    typeof search.profile === "string" &&
    (SAMPLE_PROFILES as readonly string[]).includes(search.profile)
  ) {
    out.profile = search.profile as SampleProfile;
  }
  if (typeof search.card === "string" && /^[a-z]+$/.test(search.card)) {
    out.card = search.card;
  }
  return out;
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
