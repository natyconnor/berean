import type { PassageRecall } from "@/components/memory/passage/passage-recalls";
import {
  hasStartedPassage,
  nextNewVerse,
  PASSAGE_SESSION_PHASE_LABELS,
  remainingAddsIn,
  repairResultLine,
  type RopeStartOverride,
} from "@/components/memory/passage/passage-session-model";
import { PRACTICE_STAGES } from "@/components/memory/practice/practice-stages";
import {
  dueFrontierIndex,
  PASSAGE_PASS_ACCURACY,
  rehearsalStartIndex,
  ropePieceIndexes,
  sectionStartIndex,
} from "@/lib/passage-frontier";
import type { PassagePiece } from "@/lib/passage-pieces";
import {
  reconcilePassagePhase,
  type PassageSessionPhase,
  type PassageSessionState,
} from "@/lib/passage-session";

/*
 * What the learner did on the Learn session's screen (`LearnSession`): where
 * the warm-up starts, which optional recital they chose, and the result being
 * read. Where the passage itself stands is `PassageProgress`.
 */

/** What a graded try's result shows beyond its score. */
export type LearnResult =
  /** Under 85% on a warm-up or section recital: "Need a refresher?". */
  | { kind: "refresher-offer" }
  | { kind: "repair"; line: string }
  | { kind: "first-letters"; tryAgain: boolean }
  /**
   * A refresher's From memory try, which saves nothing. `passedWarmup`: 100%
   * on the warm-up's verses counts as the warm-up, even after a logged miss.
   */
  | { kind: "practice"; passedWarmup: boolean };

export interface LearnSessionState {
  ropeStart: RopeStartOverride;
  /** The section or Connect recital the learner chose from its panel. */
  reciting: "section" | "connect" | null;
  /**
   * The card as it was when its try was checked, kept until Continue. The
   * passage has already moved on underneath it.
   */
  held: PassageRecall | null;
  result: LearnResult | null;
  /** Starting the next verse is being saved. */
  starting: boolean;
}

export type LearnSessionAction =
  | { type: "ropeStartChosen"; start: RopeStartOverride }
  | { type: "reciteChosen"; reciting: "section" | "connect" }
  | { type: "starting" }
  | { type: "startFailed" }
  | { type: "started" }
  /** A saved try. `held` is null for a read, which goes straight on. */
  | { type: "graded"; held: PassageRecall | null; result: LearnResult | null }
  /** A refresher try. The logged try under it stays held. */
  | { type: "refresherGraded"; result: LearnResult }
  /** A refresher step opened: an empty card, over the same held try. */
  | { type: "resultCleared" }
  /** Continue on a result, with the phase the passage is in by then. */
  | { type: "continued"; phase: PassageSessionPhase }
  | { type: "warmupSkipped" }
  /** Continue on the section panel, or Skip for now on Connect. */
  | { type: "recitalSkipped" };

export const INITIAL_LEARN_SESSION: LearnSessionState = {
  ropeStart: "rehearsal",
  reciting: null,
  held: null,
  result: null,
  starting: false,
};

/** The phase each optional recital belongs to. */
const RECITAL_PHASE = {
  section: "section-complete",
  connect: "connect",
} as const satisfies Record<string, PassageSessionPhase>;

export function learnSessionReducer(
  state: LearnSessionState,
  action: LearnSessionAction,
): LearnSessionState {
  switch (action.type) {
    case "ropeStartChosen":
      return { ...state, ropeStart: action.start };
    case "reciteChosen":
      return { ...state, reciting: action.reciting };
    case "starting":
      return { ...state, starting: true };
    case "startFailed":
      return { ...state, starting: false };
    case "started":
      return {
        ...state,
        ropeStart: "rehearsal",
        reciting: null,
        held: null,
        starting: false,
      };
    case "graded":
      return { ...state, held: action.held, result: action.result };
    case "refresherGraded":
      return { ...state, result: action.result };
    case "resultCleared":
      return { ...state, result: null };
    case "continued":
      return {
        ...state,
        held: null,
        result: null,
        // A warm-up and its quick fix keep the start the learner picked.
        ropeStart:
          action.phase === "rope" || action.phase === "stall-repair"
            ? state.ropeStart
            : "rehearsal",
        reciting:
          state.reciting && action.phase === RECITAL_PHASE[state.reciting]
            ? state.reciting
            : null,
      };
    case "warmupSkipped":
      return { ...state, held: null, ropeStart: "rehearsal" };
    case "recitalSkipped":
      return { ...state, held: null, reciting: null };
  }
}

/**
 * A Learning passage refreshes only its warm-up and section recital (R32,
 * R37): never the new verse, Fix a tricky spot or Connect (R31, R38).
 */
export function isRefreshable(
  phase: PassageSessionPhase,
  reciting: LearnSessionState["reciting"],
): boolean {
  return (
    phase === "rope" || (phase === "section-complete" && reciting === "section")
  );
}

/** A saved try's result line or offer; `next` is where the session goes on. */
export function learnResult({
  phase,
  reciting,
  accuracy,
  next,
}: {
  /** The phase the try was made in. */
  phase: PassageSessionPhase;
  reciting: LearnSessionState["reciting"];
  accuracy: number;
  next: PassageSessionState;
}): LearnResult | null {
  const passed = accuracy >= PASSAGE_PASS_ACCURACY;
  if (phase === "stall-repair") {
    return {
      kind: "repair",
      line: repairResultLine(passed, nextNewVerse(next)),
    };
  }
  return isRefreshable(phase, reciting) && !passed
    ? { kind: "refresher-offer" }
    : null;
}

export type LearnScreen =
  /** A new passage's first verse starts by itself. */
  | "first-verse"
  | "next-verse"
  | "section"
  | "connect"
  | "done-today"
  | "recall";

/** Which panel or card the Learn session shows. */
export function learnScreen(
  session: PassageSessionState,
  { held, reciting }: Pick<LearnSessionState, "held" | "reciting">,
): LearnScreen {
  const phase = settledPhase(session);
  if (phase === "offer-introduce" && !hasStartedPassage(session.pieces)) {
    return "first-verse";
  }
  if (held) return "recall";
  switch (phase) {
    case "offer-introduce":
      return "next-verse";
    case "section-complete":
      return reciting === "section" ? "recall" : "section";
    case "connect":
      return reciting === "connect" ? "recall" : "connect";
    case "frontier-locked":
    case "budget-exhausted":
      return "done-today";
    case "rope":
    case "stall-repair":
    case "frontier":
    case "passage-complete":
      return "recall";
  }
}

/** The session's phase, checked against what is due at its clock. */
export function settledPhase(
  session: PassageSessionState,
): PassageSessionPhase {
  return reconcilePassagePhase(
    session.phase,
    session.pieces,
    remainingAddsIn(session),
    session.now,
  );
}

/** The header's step: the new verse's learn stage, or the phase's own name. */
export function learnPhaseLabel(session: PassageSessionState): string {
  if (session.phase === "frontier") {
    const due = dueFrontierIndex(session.pieces, session.now);
    const piece = due === null ? undefined : session.pieces[due];
    if (piece) return learnStageLabel(piece.learnStage);
  }
  return PASSAGE_SESSION_PHASE_LABELS[settledPhase(session)];
}

export function learnStageLabel(learnStage: number): string {
  return PRACTICE_STAGES[learnStage]?.label ?? "Learn";
}

/** The earlier starts a warm-up can offer, when they reach back further. */
export function warmupStarts(
  pieces: readonly PassagePiece[],
  wordCounts: readonly number[] | undefined,
): { section: boolean; beginning: boolean } {
  const rope = ropePieceIndexes(pieces);
  const usual = rehearsalStartIndex(pieces, wordCounts);
  return {
    section: sectionStartIndex(pieces, rope.at(-1) ?? 0) < usual,
    beginning: (rope[0] ?? 0) < usual,
  };
}
