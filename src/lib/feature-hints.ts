/**
 * Stable IDs for staged-onboarding hints. Keep IDs stable across releases so
 * persisted dismissals/completions in `userFeatureHints` continue to apply.
 *
 * Naming convention: `<feature>-<stage>` describes both what is being taught
 * and at which point in the journey it appears.
 */
export const FEATURE_HINTS = {
  /** Wave 1 inline-card teaching the `@` verse-link interaction. */
  VERSE_LINKS_AFTER_NOTES: "verse-links-after-notes",
  /** Wave 2 starter tag library suggestion after first tag use. */
  STARTER_TAGS_AFTER_FIRST_TAG: "starter-tags-after-first-tag",
  /** Follow-up explanation shown the first time Memory is opened. */
  MEMORY_FIRST_OPEN_EXPLAINER: "memory-first-open-explainer",
  /** Wave 4 reveal callout pointing at the now-visible Search toolbar button. */
  SEARCH_REVEAL_AFTER_LIBRARY: "search-reveal-after-library",
  /**
   * Legacy Wave 5 callout for the removed Compose/Read toggle. Retained so
   * persisted rows stay valid; no longer surfaced.
   */
  READING_MODE_REVEAL: "reading-mode-reveal",
  /** Wave 5 callout on the reader's Expand switch once a chapter has many notes. */
  EXPAND_NOTES_REVEAL: "expand-notes-reveal",
  /** "How memorizing works" inside the Memorize sheet until the first start. */
  MEMORIZE_EXPLAINER: "memorize-explainer",
  /**
   * Legacy "Don't ask again" for the reader's heart popover, which now always
   * offers Memorize. Retained so persisted rows stay valid; no longer read.
   */
  HEART_MEMORIZE_NUDGE: "heart-memorize-nudge",
  /** Session summary banner the first time a verse is memorized. */
  CELEBRATE_FIRST_VERSE: "celebrate-first-verse",
  /** Toast the first time a verse or passage is mastered. */
  CELEBRATE_FIRST_MASTERED: "celebrate-first-mastered",
  /**
   * One-off popover on the chapter header's Memorize button for people who
   * finished the app tour before it taught Memorize. Seeing the tour's
   * Memorize step completes it.
   */
  CHAPTER_MEMORIZE_NEW: "chapter-memorize-new",
} as const;

export type FeatureHintId = (typeof FEATURE_HINTS)[keyof typeof FEATURE_HINTS];

export const HINT_QUEUE_COOLDOWN_MS = 1 * 60 * 1000;

export interface FeatureHintMetadata {
  /**
   * Higher-priority hints win when multiple eligible surfaces are mounted at
   * the same time. Request order is used only as a tie-breaker.
   */
  priority: number;
}

export const FEATURE_HINT_METADATA: Record<FeatureHintId, FeatureHintMetadata> =
  {
    [FEATURE_HINTS.VERSE_LINKS_AFTER_NOTES]: { priority: 50 },
    [FEATURE_HINTS.STARTER_TAGS_AFTER_FIRST_TAG]: { priority: 40 },
    [FEATURE_HINTS.MEMORY_FIRST_OPEN_EXPLAINER]: { priority: 90 },
    [FEATURE_HINTS.SEARCH_REVEAL_AFTER_LIBRARY]: { priority: 70 },
    [FEATURE_HINTS.READING_MODE_REVEAL]: { priority: 0 },
    [FEATURE_HINTS.EXPAND_NOTES_REVEAL]: { priority: 60 },
    [FEATURE_HINTS.MEMORIZE_EXPLAINER]: { priority: 0 },
    [FEATURE_HINTS.HEART_MEMORIZE_NUDGE]: { priority: 0 },
    [FEATURE_HINTS.CELEBRATE_FIRST_VERSE]: { priority: 0 },
    [FEATURE_HINTS.CELEBRATE_FIRST_MASTERED]: { priority: 0 },
    [FEATURE_HINTS.CHAPTER_MEMORIZE_NEW]: { priority: 65 },
  };
