import type {
  PassageRecallHint,
  PassageRecallMode,
} from "@/components/memory/passage/passage-recall-card";
import {
  chromeStage,
  frontierHint,
  joinPieceTexts,
  pickUpCue,
  pieceCardTitle,
  pieceStatus,
  PRACTICE_ROPE_PROMPT_COPY,
  sectionIndexes,
  stopBeforeCue,
  verseCountIn,
  WARMUP_PROMPT_COPY,
  windowTitle,
} from "@/components/memory/passage/passage-session-model";
import {
  firstLettersHintText,
  passageVersesIn,
} from "@/components/memory/passage/use-passage-review";
import type { VerseRefresherPhase } from "@/components/memory/practice/use-verse-refresher";
import type { CompositePassageSegment } from "@/hooks/use-esv-composite-passage";
import { NOW_TRY_WITHOUT_HINTS } from "@/lib/memory-copy";
import {
  compositeHintForWindow,
  dueFrontierIndex,
} from "@/lib/passage-frontier";
import type { PassagePiece } from "@/lib/passage-pieces";
import type { PassageSessionState } from "@/lib/passage-session";
import type { PassageVerseKey } from "@/lib/passage-shaky";
import { repairHint, seededRandom } from "@/lib/verse-hint";

/*
 * What a passage session asks the learner to recite: the title, answer text,
 * hint and cues of one recall card. `learnRecall` builds the Learning
 * session's cards and `wholePassageRecall` the Review and Refresh ones.
 */

/** One recall card's content. */
export type PassageRecall = {
  mode: PassageRecallMode;
  /** A rope recital's pieces, the range a Learning refresher hints. */
  pieceIndexes?: readonly number[];
  title: string;
  subtitle?: string;
  promptLine: string;
  versePlainText: string;
  loading: boolean;
  error: string | null;
  retry: () => void;
  hint: PassageRecallHint;
  /** End of the verse before this recall when it starts mid-passage. */
  pickUpCue: string | null;
  /** Start of the verse after this recall when it is typed from memory. */
  stopBeforeCue: string | null;
  learnStage: number;
  stageReps: number;
  status: "learning" | "reviewing";
  showJourneyBar: boolean;
  readContinue: boolean;
};

/** The passage's text, one entry per piece, and how loading it went. */
type RecallText = {
  pieceTexts: readonly string[];
  loading: boolean;
  error: string | null;
  retry: () => void;
};

/** Where the refresher is, and what its First letters steps hint. */
type RefresherHint = {
  phase: VerseRefresherPhase;
  /** Picks step 1's random half, verse by verse. */
  seed: number;
  /** The verses step 1 missed, first-lettered on every word. */
  everyWordVerses: readonly PassageVerseKey[];
};

const FROM_MEMORY_PASSAGE_HINT =
  "No hint text. Type the passage from memory — verse numbers not needed — then check your answer.";
const FROM_MEMORY_VERSE_HINT =
  "No hint text. Type the verse from memory, then check your answer.";
const TYPE_THIS_PART_PROMPT = "Type this part from memory";

function everyWordHint(
  segments: readonly CompositePassageSegment[],
  verses: readonly PassageVerseKey[],
): PassageRecallHint {
  return {
    type: "text",
    text: firstLettersHintText(segments, verses),
    label: "Hint",
  };
}

/** Step 1: a random half of first letters on `targets`, verse by verse. */
function halfHint(
  segments: readonly CompositePassageSegment[],
  targets: readonly PassageVerseKey[],
  seed: number,
): PassageRecallHint {
  return {
    type: "text",
    text: firstLettersHintText(segments, targets, seededRandom(seed)),
    label: "Hint",
  };
}

/**
 * The refresher's hint: step 1 shows a random half of first letters on shaky
 * verses and on verses the held miss scored under 85%, every other word blank
 * in place, verse by verse even inside one piece; with none of those among the
 * verses recited, on every verse. The every-word step shows first letters on
 * every word of the verses step 1 missed. From memory shows none.
 */
function wholePassageHint(
  segments: readonly CompositePassageSegment[],
  targets: readonly PassageVerseKey[],
  refresher: RefresherHint,
): PassageRecallHint {
  switch (refresher.phase) {
    case "off":
      return { type: "hidden", message: FROM_MEMORY_PASSAGE_HINT };
    case "step1":
      return halfHint(segments, targets, refresher.seed);
    case "every-word":
      return everyWordHint(segments, refresher.everyWordVerses);
    case "step2":
      return { type: "hidden", message: NOW_TRY_WITHOUT_HINTS };
  }
}

/**
 * A whole-passage recital over `indexes`: the whole passage on a Memorized
 * one, the learned verses on a Learning one's Refresh, which never claims to
 * be the whole passage.
 */
export function wholePassageRecall({
  packName,
  pieces,
  indexes,
  text,
  segments,
  targets,
  refresher,
}: {
  packName: string;
  pieces: readonly PassagePiece[];
  indexes: readonly number[];
  text: RecallText;
  /** The verses recited: the whole passage, or a Refresh's learned window. */
  segments: readonly CompositePassageSegment[];
  /** Shaky verses and the held miss's weak ones. */
  targets: readonly PassageVerseKey[];
  refresher: RefresherHint;
}): PassageRecall {
  const whole = indexes.length === pieces.length;
  return {
    mode: "review",
    title: whole ? packName : windowTitle(packName, pieces, indexes),
    subtitle: whole
      ? `${verseCountIn(pieces)} verses · whole passage`
      : undefined,
    promptLine: whole
      ? "Recite the whole passage from memory"
      : TYPE_THIS_PART_PROMPT,
    versePlainText: joinPieceTexts(pieces, indexes, text.pieceTexts),
    loading: text.loading,
    error: text.error,
    retry: text.retry,
    hint: wholePassageHint(segments, targets, refresher),
    pickUpCue: null,
    stopBeforeCue: null,
    learnStage: 3,
    stageReps: 0,
    status: "reviewing",
    showJourneyBar: false,
    readContinue: false,
  };
}

function ropeRecall({
  packName,
  pieces,
  indexes,
  text,
  subtitle,
  promptLine,
}: {
  packName: string;
  pieces: readonly PassagePiece[];
  indexes: readonly number[];
  text: RecallText;
  subtitle?: string;
  promptLine: string;
}): PassageRecall {
  const { pieceTexts } = text;
  const start = indexes[0] ?? 0;
  const end = (indexes[indexes.length - 1] ?? 0) + 1;
  const allHidden = pieces
    .filter((_, index) => indexes.includes(index))
    .every((piece) => piece.attachment === "solid");

  return {
    mode: "rope",
    pieceIndexes: indexes,
    title: windowTitle(packName, pieces, indexes),
    subtitle,
    promptLine,
    versePlainText: joinPieceTexts(pieces, indexes, pieceTexts),
    loading: text.loading,
    error: text.error,
    retry: text.retry,
    hint: allHidden
      ? { type: "hidden", message: FROM_MEMORY_PASSAGE_HINT }
      : {
          type: "text",
          text: compositeHintForWindow(pieces, start, end, pieceTexts),
          label: "Hint",
        },
    pickUpCue: pickUpCue(pieces, pieceTexts, start)?.text ?? null,
    stopBeforeCue: allHidden ? stopBeforeCue(pieceTexts, end - 1) : null,
    learnStage: chromeStage(pieces, indexes),
    stageReps: 0,
    status: "learning",
    showJourneyBar: false,
    readContinue: false,
  };
}

/** Fix a tricky spot: the window just missed, in the clear but for its misses. */
function repairRecall(
  packName: string,
  session: PassageSessionState,
  text: RecallText,
): PassageRecall {
  const { pieces, repair } = session;
  const indexes = session.rehearsalRopeIndexes ?? [];
  const { answer, tokens } = repairHint(
    joinPieceTexts(pieces, indexes, text.pieceTexts),
    repair?.blanks ?? [],
    repair?.seed ?? 0,
  );
  return {
    mode: "repair",
    title: windowTitle(packName, pieces, indexes),
    subtitle: "Try this part again",
    promptLine: "Fill in the blanks from memory.",
    versePlainText: answer,
    loading: text.loading,
    error: text.error,
    retry: text.retry,
    hint: { type: "tokens", tokens, label: "Hint" },
    pickUpCue: null,
    stopBeforeCue: null,
    learnStage: chromeStage(pieces, indexes),
    stageReps: 0,
    status: "learning",
    showJourneyBar: false,
    readContinue: false,
  };
}

/** The new verse being learned, at its own step. */
function frontierRecall(
  session: PassageSessionState,
  text: RecallText,
): PassageRecall | null {
  const { pieces } = session;
  const { pieceTexts } = text;
  const due = dueFrontierIndex(pieces, session.now);
  const piece = due === null ? undefined : pieces[due];
  if (due === null || !piece) return null;
  const verseText = pieceTexts[due] ?? "";
  const masked = frontierHint(verseText, piece.learnStage, piece.stageReps);
  const hidden = masked.stage === "hidden";
  return {
    mode: "frontier",
    title: pieceCardTitle(piece),
    promptLine:
      masked.stage === "full"
        ? "Read it through, then continue"
        : hidden
          ? "Type the verse from memory"
          : "Type what you remember",
    versePlainText: verseText,
    loading: text.loading,
    error: text.error,
    retry: text.retry,
    hint: hidden
      ? { type: "hidden", message: FROM_MEMORY_VERSE_HINT }
      : { type: "tokens", tokens: masked.tokens },
    pickUpCue: hidden
      ? (pickUpCue(pieces, pieceTexts, due, { includeLearning: true })?.text ??
        null)
      : null,
    stopBeforeCue: hidden ? stopBeforeCue(pieceTexts, due) : null,
    learnStage: piece.learnStage,
    stageReps: piece.stageReps,
    status: pieceStatus(piece),
    showJourneyBar: true,
    readContinue: masked.stage === "full",
  };
}

/** The Learning session's card for its phase, or null when a panel shows. */
export function learnRecall({
  packName,
  session,
  reciting,
  text,
  ropeIndexes,
}: {
  packName: string;
  session: PassageSessionState;
  /** The optional recital the learner chose from its panel. */
  reciting: "section" | "connect" | null;
  text: RecallText;
  /** The warm-up's pieces, from the start the learner picked. */
  ropeIndexes: readonly number[];
}): PassageRecall | null {
  const { pieces, phase, rehearsalRopeIndexes } = session;
  const rope = (
    indexes: readonly number[],
    promptLine: string,
    subtitle?: string,
  ) =>
    indexes.length === 0
      ? null
      : ropeRecall({ packName, pieces, indexes, text, subtitle, promptLine });

  switch (phase) {
    case "offer-introduce":
    case "frontier-locked":
    case "budget-exhausted":
      return null;
    case "section-complete":
      return reciting === "section"
        ? rope(
            sectionIndexes(pieces),
            "Recite this section from memory",
            "This section",
          )
        : null;
    case "connect":
      return reciting === "connect"
        ? rope(
            rehearsalRopeIndexes && rehearsalRopeIndexes.length > 0
              ? rehearsalRopeIndexes
              : ropeIndexes.slice(-2),
            "Type both verses together",
            "Together",
          )
        : null;
    case "stall-repair":
      return repairRecall(packName, session, text);
    case "frontier":
      return frontierRecall(session, text);
    case "rope":
      return rope(ropeIndexes, WARMUP_PROMPT_COPY);
    case "passage-complete":
      return rope(ropeIndexes, PRACTICE_ROPE_PROMPT_COPY);
    default:
      return phase satisfies never;
  }
}

/**
 * A Learning warm-up or section recital as its refresher: a random half of
 * first letters on every verse of the same range (`segments`), then first
 * letters on every word of the verses that missed, then no hints.
 */
export function learnRefresherRecall(
  base: PassageRecall,
  segments: readonly CompositePassageSegment[],
  refresher: RefresherHint,
): PassageRecall {
  return {
    ...base,
    hint:
      refresher.phase === "step1"
        ? halfHint(segments, passageVersesIn(segments), refresher.seed)
        : refresher.phase === "every-word"
          ? everyWordHint(segments, refresher.everyWordVerses)
          : { type: "hidden", message: NOW_TRY_WITHOUT_HINTS },
  };
}

/**
 * Keep the result-view hint/prompt frozen on `base`, but overlay journey
 * fields from the progressed piece so the learning bar advances on check.
 */
export function withJourneyProgress(
  base: PassageRecall,
  next: PassageSessionState,
): PassageRecall {
  const pending = next.pendingMutation;
  if (!pending || pending.name !== "recordAttempt") return base;
  if (typeof pending.pieceIndex !== "number") return base;
  const progressed = next.pieces[pending.pieceIndex];
  if (!progressed) return base;
  return {
    ...base,
    learnStage: progressed.learnStage,
    stageReps: progressed.stageReps,
    status: pieceStatus(progressed),
  };
}
