/** Card catalog: order, act, ground, and the rules shown in the notes panel. */

export const ACTS = [
  "Opening",
  "Where you were",
  "What you wrote and marked",
  "Hidden in your heart",
  "What it was about",
  "Your response",
] as const;

export type CardTheme = "candle" | "parch" | "indigo" | "night";

export type CardId =
  | "empty"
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

export type CardDef = {
  id: CardId;
  act: number;
  title: string;
  theme: CardTheme;
  share?: boolean;
  rule: string;
  data: string;
};

export const CARD_DEFS: readonly CardDef[] = [
  {
    id: "empty",
    act: 0,
    title: "Nothing yet",
    theme: "candle",
    rule: "Only for a year with no activity at all. Replaces every other card.",
    data: "No notes, highlights, links, hearts or Memory practice in the year.",
  },
  {
    id: "open",
    act: 0,
    title: "Opening",
    theme: "candle",
    rule: "Always. Stats appear only for what was used.",
    data: "Counts for the calendar year in your time zone.",
  },
  {
    id: "shelf",
    act: 1,
    title: "The bookshelf",
    theme: "parch",
    rule: "Any notes, or memorized verses for Memory-only users.",
    data: "Notes per book (once per book a note is anchored in). Spine width = verse count; height = √(count ÷ max).",
  },
  {
    id: "home",
    act: 1,
    title: "Home chapter",
    theme: "parch",
    rule: "A chapter with 3+ notes. Timeline only when they span 3+ days in 2+ months; otherwise top chapters and books.",
    data: "Notes, highlights, verses memorized and links in that chapter, each on its day. Rankings count a note once per chapter or book.",
  },
  {
    id: "words",
    act: 2,
    title: "Words written",
    theme: "parch",
    rule: "1,000+ words written in notes.",
    data: "Words in notes created this year, quoted verse lines left out. Book lengths are approximate.",
  },
  {
    id: "web",
    act: 2,
    title: "Cross-reference web",
    theme: "indigo",
    share: true,
    rule: "5+ links this year.",
    data: "verseLinks plus @ links inside notes (note anchor ↔ linked verse), dated by creation.",
  },
  {
    id: "poem",
    act: 2,
    title: "Found poem",
    theme: "parch",
    share: true,
    rule: "10+ highlights this year.",
    data: "Highlighted ranges sliced from the ESV verse text, in Bible order.",
  },
  {
    id: "page",
    act: 2,
    title: "The page you marked most",
    theme: "parch",
    share: true,
    rule: "A chapter with 3+ highlights.",
    data: "That chapter's ESV text with every highlight in place.",
  },
  {
    id: "color",
    act: 2,
    title: "Your year in color",
    theme: "parch",
    rule: "10+ highlights across 3+ months.",
    data: "One tile per highlight, by month, in the order made.",
  },
  {
    id: "heart",
    act: 3,
    title: "Hidden in your heart",
    theme: "night",
    share: true,
    rule: "1+ verse memorized this year.",
    data: "Memorized date = first counted Review try after Start over (fallback: last Learn try at From memory).",
  },
  {
    id: "strength",
    act: 3,
    title: "How long they hold",
    theme: "night",
    share: true,
    rule: "5+ memorized verses with reviews in 3+ months.",
    data: "Gap between the last Review try before each month end and the next; current intervalDays for the latest.",
  },
  {
    id: "clock",
    act: 3,
    title: "When you practiced",
    theme: "night",
    rule: "20+ tries.",
    data: "Local hour and weekday of each counted try (verses and passages), in today's time zone.",
  },
  {
    id: "climb",
    act: 3,
    title: "The climb",
    theme: "night",
    rule: "5+ memorized across 2+ months.",
    data: "Memorized dates; Mastered estimated from when the review gap first reached 30 days.",
  },
  {
    id: "hard",
    act: 3,
    title: "Hardest-won verse",
    theme: "night",
    share: true,
    rule: "A memorized verse with 3+ slips or 20+ counted tries.",
    data: "Each counted try's accuracy; a slip is a Review try under 60%.",
  },
  {
    id: "rhythm",
    act: 3,
    title: "Your rhythm",
    theme: "night",
    rule: "10+ practice days.",
    data: "Days with a counted try; shade = tries that day.",
  },
  {
    id: "carried",
    act: 3,
    title: "Carried with you",
    theme: "night",
    rule: "50+ tries.",
    data: "Verse word count per recited try (Read steps excluded); time from durationMs.",
  },
  {
    id: "ladder",
    act: 3,
    title: "The ladder",
    theme: "night",
    rule: "5+ verses started this year.",
    data: "Highest Learn stage reached per verse, then Memorized and Mastered.",
  },
  {
    id: "word",
    act: 4,
    title: "Word of the year",
    theme: "candle",
    share: true,
    rule: "A word in 3+ items across at least two of notes, highlights and memorized verses.",
    data: "Counted once per item; common words skipped, plurals merged.",
  },
  {
    id: "line",
    act: 4,
    title: "Note of the year",
    theme: "parch",
    share: true,
    rule: "A note with 20+ words of your own. One candidate: shown as is; 2–3: pick one.",
    data: "Score: length (log), edited on a later day, on the verse of the year or most-noted chapter, first-person and reflective words; minus outlines, lists and mostly-question notes. Excerpt: best 1–3 sentences, 12–60 words. One per chapter while others are left.",
  },
  {
    id: "compass",
    act: 4,
    title: "Study compass",
    theme: "indigo",
    share: true,
    rule: "Notes in 4+ months. No Memory → no up-down axis.",
    data: "Across: share of a month's notes in its 3 busiest chapters. Up: share of active days spent in Memory.",
  },
  {
    id: "verse",
    act: 4,
    title: "Verse of the year",
    theme: "parch",
    share: true,
    rule: "Any verse-level activity.",
    data: "Most kinds of activity (note, highlight, heart, Memory, link), then most days.",
  },
  {
    id: "recite",
    act: 5,
    title: "Recite it once more",
    theme: "candle",
    rule: "Verse text loaded. Memory users recite; others read it word by word.",
    data: "Checked in the browser only (LCS word diff). Nothing is saved.",
  },
  {
    id: "letter",
    act: 5,
    title: "Your year, in your words",
    theme: "candle",
    rule: "Always.",
    data: "Kept in this browser only for now.",
  },
  {
    id: "end",
    act: 5,
    title: "Your year",
    theme: "candle",
    share: true,
    rule: "Always. Tiles only for what was used.",
    data: "Totals from the cards above.",
  },
];

/** Memory cards in priority order; the first five eligible are shown. */
export const MEMORY_PRIORITY: readonly CardId[] = [
  "heart",
  "strength",
  "clock",
  "climb",
  "hard",
  "rhythm",
  "carried",
  "ladder",
];

export const MAX_MEMORY_CARDS = 5;
