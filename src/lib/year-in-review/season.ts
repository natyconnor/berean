/**
 * Local-calendar season for Year in Review. `Date` getters are the viewer's
 * local time zone (the same clock the rest of the app UI uses).
 */

/** Dec 1–31: this year. Jan 1–14: last year. Otherwise the season is closed. */
export function getActiveReviewYear(now: Date): number | null {
  const month = now.getMonth();
  const day = now.getDate();
  if (month === 11) return now.getFullYear();
  if (month === 0 && day <= 14) return now.getFullYear() - 1;
  return null;
}

/**
 * Newest year Settings may list. A year is eligible from Dec 1 of that year,
 * so Jan–Nov still show last year and never the unfinished current year.
 */
export function getMaxEligibleSettingsYear(now: Date): number {
  if (now.getMonth() === 11) return now.getFullYear();
  return now.getFullYear() - 1;
}

/**
 * `/year-in-review` with no `?year=`. During Jan 1–14 this is the active
 * review year (last year), not the empty new calendar year.
 */
export function getDefaultReviewYear(now: Date): number {
  return getActiveReviewYear(now) ?? getMaxEligibleSettingsYear(now);
}
