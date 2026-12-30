/** Card catalog: order, act and ground. Act 3 is Memory. */

export type CardTheme = "candle" | "parch" | "indigo" | "night";

export type CardId =
  | "open"
  | "shelf"
  | "home"
  | "words"
  | "web"
  | "poem"
  | "page"
  | "color"
  | "heart"
  | "strength"
  | "clock"
  | "climb"
  | "hard"
  | "rhythm"
  | "carried"
  | "ladder"
  | "word"
  | "line"
  | "compass"
  | "verse"
  | "recite"
  | "letter"
  | "end";

export type CardDef = { id: CardId; act: number; theme: CardTheme };

export const MEMORY_ACT = 3;

/**
 * Slides that need repeated activity. A year is listed only when at least
 * {@link MIN_REPEATED_ACTIVITY_CARDS} of these meet their own minimums.
 * Counted before the Memory cap; `page` counts when the marked chapter exists,
 * even if Bible text has not loaded.
 */
export const REPEATED_ACTIVITY_CARD_IDS = [
  "home",
  "words",
  "compass",
  "web",
  "page",
  "color",
  "clock",
  "climb",
  "hard",
  "rhythm",
  "carried",
  "ladder",
] as const satisfies readonly CardId[];

export const MIN_REPEATED_ACTIVITY_CARDS = 3;

/** Memory cards are in priority order: only the first eligible ones show. */
export const CARD_DEFS: readonly CardDef[] = [
  { id: "open", act: 0, theme: "candle" },
  { id: "shelf", act: 1, theme: "parch" },
  { id: "home", act: 1, theme: "parch" },
  { id: "words", act: 2, theme: "parch" },
  { id: "web", act: 2, theme: "indigo" },
  { id: "poem", act: 2, theme: "parch" },
  { id: "page", act: 2, theme: "parch" },
  { id: "color", act: 2, theme: "parch" },
  { id: "heart", act: MEMORY_ACT, theme: "night" },
  { id: "strength", act: MEMORY_ACT, theme: "night" },
  { id: "clock", act: MEMORY_ACT, theme: "night" },
  { id: "climb", act: MEMORY_ACT, theme: "night" },
  { id: "hard", act: MEMORY_ACT, theme: "night" },
  { id: "rhythm", act: MEMORY_ACT, theme: "night" },
  { id: "carried", act: MEMORY_ACT, theme: "night" },
  { id: "ladder", act: MEMORY_ACT, theme: "night" },
  { id: "word", act: 4, theme: "candle" },
  { id: "line", act: 4, theme: "parch" },
  { id: "compass", act: 4, theme: "indigo" },
  { id: "verse", act: 4, theme: "parch" },
  { id: "recite", act: 5, theme: "candle" },
  { id: "letter", act: 5, theme: "candle" },
  { id: "end", act: 5, theme: "candle" },
];

export const MAX_MEMORY_CARDS = 5;
