import { useReducer } from "react";

import { useFirstMasteredToast } from "@/components/memory/celebrate/use-milestone-hint";
import {
  sessionFromView,
  tzOffsetMinutesAt,
} from "@/components/memory/passage/passage-session-model";
import type { PassageView } from "@/components/memory/passage/passage-session-types";
import { notePassageDueBadgeAfterSave } from "@/lib/due-badge-session";
import { isDueForReview } from "@/lib/memory-scheduler";
import { localDayIndex, remainingIntroduces } from "@/lib/passage-frontier";
import {
  reconcilePassagePhase,
  type PassageSessionState,
} from "@/lib/passage-session";
import type { PassageVerseKey } from "@/lib/passage-shaky";
import { getViewerTimeZone } from "@/lib/viewer-timezone";

/*
 * The passage as the open session has it: the view it opened with, then what
 * each save returned. It outlives the Learn session, whose last result hands
 * over to Review in place.
 */

export interface PassageProgress {
  status: PassageView["status"];
  session: PassageSessionState;
  /**
   * The due date the session opened with, then after the try that finished
   * learning and each counted review.
   */
  dueAt: number;
  /**
   * The passage was not due when its review began, so reciting it is practice
   * only. Set when it opens Memorized, or when a Learning try finds it
   * Memorized. A counted review leaves it alone.
   */
  practiceOnly: boolean;
  shakyVerses: readonly PassageVerseKey[];
  /**
   * The Learn session is showing. It stays up after the try that finishes the
   * passage, until the learner continues past that result.
   */
  learning: boolean;
  /**
   * The by-heart moment. The passage just became known by heart: "pending"
   * holds it until the learner continues past the result that finished it.
   * "owed" was missed by leaving early, and shows once this session has its
   * text.
   */
  moment: "pending" | "showing" | "owed" | null;
}

export type PassageProgressAction =
  /** A step that saves nothing, e.g. Skip warm-up. */
  | { type: "stepped"; session: PassageSessionState }
  /** The next verse was started. */
  | {
      type: "introduced";
      next: PassageSessionState;
      view: PassageView;
      now: number;
    }
  /** A Learning try was saved; `held` while its result stays on screen. */
  | {
      type: "learned";
      next: PassageSessionState;
      view: PassageView;
      now: number;
      held: boolean;
    }
  /** A counted review was saved. */
  | { type: "reviewed"; view: PassageView; now: number }
  /** A practice recital may clear shaky verses, and changes nothing else. */
  | { type: "practiced"; view: PassageView }
  /** The learner continued past a Learning result. */
  | { type: "continued" }
  | { type: "momentSeen" };

function isPracticeOnly({ status, dueAt }: PassageView, now: number): boolean {
  return status !== "building" && !isDueForReview({ status, dueAt }, now);
}

export function initialPassageProgress(
  view: PassageView,
  now: number,
): PassageProgress {
  return {
    status: view.status,
    session: sessionFromView(
      view,
      now,
      tzOffsetMinutesAt(now),
      undefined,
      getViewerTimeZone(),
    ),
    dueAt: view.dueAt,
    practiceOnly: isPracticeOnly(view, now),
    shakyVerses: view.shakyVerses ?? [],
    learning: view.status === "building",
    moment: view.needsCelebration ? "owed" : null,
  };
}

/** `next` with the pieces and day count the server saved. */
function savedSession(
  next: PassageSessionState,
  view: PassageView,
  now: number,
): PassageSessionState {
  return {
    ...next,
    pieces: view.pieces,
    addsOnDay: view.addsOnDay,
    addDayKey: view.addDayKey,
    now,
    pendingMutation: undefined,
  };
}

/** A saved try: the server's pieces can also move the phase on. */
function adoptTry(
  state: PassageProgress,
  next: PassageSessionState,
  view: PassageView,
  now: number,
): PassageProgress {
  const remaining = remainingIntroduces({
    addsOnDay: view.addsOnDay,
    addDayKey: view.addDayKey,
    todayKey: localDayIndex(now, tzOffsetMinutesAt(now)),
  });
  return {
    ...state,
    status: view.status,
    shakyVerses: view.shakyVerses ?? [],
    session: {
      ...savedSession(next, view, now),
      phase: reconcilePassagePhase(next.phase, view.pieces, remaining, now),
    },
    moment:
      state.status === "building" && view.needsCelebration
        ? "pending"
        : state.moment,
  };
}

export function passageProgressReducer(
  state: PassageProgress,
  action: PassageProgressAction,
): PassageProgress {
  switch (action.type) {
    case "stepped":
      return { ...state, session: action.session };
    case "introduced":
      return {
        ...state,
        status: action.view.status,
        session: savedSession(action.next, action.view, action.now),
      };
    case "learned": {
      const adopted = adoptTry(state, action.next, action.view, action.now);
      return {
        ...adopted,
        // Usually not due yet, e.g. when another device finished the passage.
        dueAt: action.view.dueAt,
        practiceOnly: isPracticeOnly(action.view, action.now),
        learning: adopted.status === "building" || action.held,
      };
    }
    case "reviewed":
      return {
        ...adoptTry(state, state.session, action.view, action.now),
        dueAt: action.view.dueAt,
      };
    case "practiced":
      return { ...state, shakyVerses: action.view.shakyVerses ?? [] };
    case "continued":
      return {
        ...state,
        learning: state.status === "building",
        moment: state.moment === "pending" ? "showing" : state.moment,
      };
    case "momentSeen":
      return { ...state, moment: null };
  }
}

/**
 * Keeps {@link PassageProgress} for one open session. Saved tries go through
 * `learned` and `reviewed`, which also update the due badge and the
 * first-mastered toast.
 */
export function usePassageProgress({
  view,
  packName,
  now,
}: {
  view: PassageView;
  packName: string;
  now: number;
}) {
  const [progress, dispatch] = useReducer(passageProgressReducer, null, () =>
    initialPassageProgress(view, now),
  );
  const celebrateMastered = useFirstMasteredToast();

  function noteSavedTry(saved: PassageView) {
    const { status, dueAt, session } = progress;
    notePassageDueBadgeAfterSave(
      view.packId,
      {
        status,
        dueAt,
        pieces: session.pieces,
        addsOnDay: session.addsOnDay,
        addDayKey: session.addDayKey,
      },
      saved,
      now,
      tzOffsetMinutesAt(now),
    );
    if (status !== "mastered" && saved.status === "mastered") {
      celebrateMastered(packName);
    }
  }

  /** Adopt a saved Learning try, whose result is `held` on screen or not. */
  const learned = (
    next: PassageSessionState,
    saved: PassageView,
    held: boolean,
  ) => {
    noteSavedTry(saved);
    dispatch({ type: "learned", next, view: saved, now, held });
  };

  /** Adopt a saved, counted review. */
  const reviewed = (saved: PassageView) => {
    noteSavedTry(saved);
    dispatch({ type: "reviewed", view: saved, now });
  };

  return { progress, dispatch, learned, reviewed };
}
