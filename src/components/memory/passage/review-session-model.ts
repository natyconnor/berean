import type { PassageView } from "@/components/memory/passage/passage-session-types";
import type { CountedTries } from "@/components/memory/passage/use-memorized-tries";
import type { SessionSummarySnapshot } from "@/components/memory/use-start-verse-refresh";
import type { ReviewSessionAttempt } from "@/lib/review-session-attempts";
import type { VerseSpan } from "../../../../shared/verse-ref";

/**
 * This session's counted tries, as a verse session records them for its
 * summary (a replaced first try, then the From memory try), and the passage's
 * next due date and status after them.
 */
export type SavedReview = {
  attempts: ReviewSessionAttempt[];
  dueAt: number;
  status?: PassageView["status"];
};

/** A passage summary kept on its history entry, shown again as it was. */
export type PassageSummarySnapshot = Extract<
  SessionSummarySnapshot,
  { kind: "passage" }
>;

function summaryAttempt(
  packName: string,
  reference: VerseSpan,
  accuracy: number,
): ReviewSessionAttempt {
  return { reference, label: packName, accuracy, offerPractice: false };
}

/** Add counted tries to the summary, the way a verse session does. */
export function withCountedTries(
  saved: SavedReview | null,
  { accuracies, view, refresherUsed }: CountedTries,
  packName: string,
  reference: VerseSpan | undefined,
): SavedReview {
  const attempts = reference
    ? accuracies.map((accuracy, index) => ({
        ...summaryAttempt(packName, reference, accuracy),
        ...(refresherUsed && index === accuracies.length - 1
          ? { refresherUsed: true }
          : {}),
      }))
    : [];
  return {
    attempts: [...(saved?.attempts ?? []), ...attempts],
    dueAt: view.dueAt,
    status: view.status,
  };
}

/**
 * Try another's From memory after a counted try: the summary row shows it
 * last, but it stays practice (no schedule, average, or Refresh).
 */
export function withPracticeTry(
  saved: SavedReview | null,
  accuracy: number,
  packName: string,
  reference: VerseSpan | undefined,
): SavedReview | null {
  if (!saved || !reference) return saved;
  return {
    ...saved,
    attempts: [
      ...saved.attempts,
      { ...summaryAttempt(packName, reference, accuracy), displayOnly: true },
    ],
  };
}
