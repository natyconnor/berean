import type { ComponentType } from "react";
import type { CardId } from "@/lib/year-in-review/cards";
import { WebCard } from "./card-web";
import { ColorCard, PageCard, PoemCard, WordsCard } from "./cards-ink";
import { ClimbCard, HeartCard, StrengthCard } from "./cards-memory";
import {
  CarriedCard,
  ClockCard,
  HardCard,
  LadderCard,
  RhythmCard,
} from "./cards-practice";
import {
  CompassCard,
  EmptyCard,
  EndCard,
  LetterCard,
  LineCard,
  ReciteCard,
  VerseCard,
  WordCard,
} from "./cards-reflect";
import { HomeCard, OpeningCard, ShelfCard } from "./cards-where";
import type { CardProps } from "./stage-api";

/** One component per card id. */
export const CARD_COMPONENTS: Record<CardId, ComponentType<CardProps>> = {
  empty: EmptyCard,
  open: OpeningCard,
  shelf: ShelfCard,
  home: HomeCard,
  words: WordsCard,
  web: WebCard,
  poem: PoemCard,
  page: PageCard,
  color: ColorCard,
  heart: HeartCard,
  strength: StrengthCard,
  clock: ClockCard,
  climb: ClimbCard,
  hard: HardCard,
  rhythm: RhythmCard,
  carried: CarriedCard,
  ladder: LadderCard,
  word: WordCard,
  line: LineCard,
  compass: CompassCard,
  verse: VerseCard,
  recite: ReciteCard,
  letter: LetterCard,
  end: EndCard,
};
