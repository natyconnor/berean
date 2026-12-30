import { getMaxEligibleSettingsYear } from "./year-in-review/season";

/** `/memory?previewSeed=year-in-review-2` */
export const YEAR_IN_REVIEW_2_SEED_TOKEN = "year-in-review-2";

/** `/memory?previewSeed=year-in-review-3` */
export const YEAR_IN_REVIEW_3_SEED_TOKEN = "year-in-review-3";

/**
 * The extra-month note on the 3-slide seed. Deleting it drops compass, so the
 * year has only home and page.
 */
export const YEAR_IN_REVIEW_DROP_NOTE_CONTENT =
  "March note. Delete this note to drop this year to 2 qualifying slides.";

export type YearInReviewPreviewSlideCount = 2 | 3;

export type YearInReviewPreviewNoteSpec = {
  content: string;
  verse: number;
  localDate: string;
};

export type YearInReviewPreviewHighlightSpec = {
  verse: number;
  localDate: string;
};

export type YearInReviewPreviewSeed = {
  book: "John";
  chapter: 3;
  timeZone: "UTC";
  notes: YearInReviewPreviewNoteSpec[];
  highlights: YearInReviewPreviewHighlightSpec[];
};

/** Listable recap year for a session clock: this year in December, else last year. */
export function listableYearFromNow(now: number): number {
  return getMaxEligibleSettingsYear(new Date(now));
}

/**
 * Home (3 notes in John 3) + page (3 highlights in John 3). The 3-slide set
 * also stamps notes in March–May so compass qualifies. All dates are in
 * `listableYear`, so the recipe works after December 2026.
 */
export function buildYearInReviewPreviewSeed(
  kind: YearInReviewPreviewSlideCount,
  listableYear: number,
): YearInReviewPreviewSeed {
  const june = `${listableYear}-06-15`;
  const notes: YearInReviewPreviewNoteSpec[] = [
    { content: "Home note 1", verse: 16, localDate: june },
    { content: "Home note 2", verse: 16, localDate: june },
    { content: "Home note 3", verse: 16, localDate: june },
  ];
  if (kind === 3) {
    notes.push(
      {
        content: YEAR_IN_REVIEW_DROP_NOTE_CONTENT,
        verse: 16,
        localDate: `${listableYear}-03-15`,
      },
      {
        content: "April note",
        verse: 16,
        localDate: `${listableYear}-04-15`,
      },
      {
        content: "May note",
        verse: 16,
        localDate: `${listableYear}-05-15`,
      },
    );
  }
  return {
    book: "John",
    chapter: 3,
    timeZone: "UTC",
    notes,
    highlights: [16, 17, 18].map((verse) => ({ verse, localDate: june })),
  };
}
